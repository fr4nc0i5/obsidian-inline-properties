import { App, FrontMatterCache, TFile } from "obsidian";
import { stringifyIfObj, trancateString } from "./utils";

export type Properties = Record<string, unknown> | string | number | boolean | null | unknown[] | undefined;

export interface ResolvedVariable {
	file: TFile;
	propertyPath: string[];
	value: Properties;
}

export default class VaultProperties {
	private app: App;
	private properties: Properties;
	private localProperties: Properties;
	private localKeysAndAllVariableKeys: string[];
	private localKeys: string[];

	constructor(app: App) {
		this.app = app;
		this.updateVaultProperties();
		this.updateLocalKeysAndAllVariableKeys();
	}

	propertyChanged = (
		file: TFile,
		newProperties: FrontMatterCache | undefined
	) => {
		const currentProperties = this.getValueByPath(
			this.properties,
			file.path
		);
		return JSON.stringify(currentProperties ?? {}) !==
			JSON.stringify(newProperties ?? {});
	};

	private updateVaultProperties() {
		this.properties = this.buildVaultTree();
	}

	updateProperties(file?: TFile) {
		this.updateVaultProperties();
		const activeFile = this.app.workspace.getActiveFile() ?? file;
		this.localProperties = activeFile
			? this.getValueByPath(this.properties, activeFile.path)
			: undefined;
		this.updateLocalKeysAndAllVariableKeys();
	}

	private buildVaultTree(): Properties {
		const tree: Properties = {};
		for (const file of this.app.vault.getMarkdownFiles()) {
			this.setAtPath(
				tree as Record<string, Properties>,
				file.path,
				this.getMarkdownProperties(file)
			);
		}
		return tree;
	}

	private setAtPath(
		obj: Record<string, Properties>,
		filePath: string,
		value: Properties
	) {
		const parts = filePath.split("/");
		let current = obj;
		for (let i = 0; i < parts.length - 1; i++) {
			if (
				typeof current[parts[i]] !== "object" ||
				current[parts[i]] === null
			) {
				current[parts[i]] = {};
			}
			current = current[parts[i]] as Record<string, Properties>;
		}
		current[parts[parts.length - 1]] = value;
	}

	private getMarkdownProperties(file: TFile): Properties {
		return this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
	}

	getLocalProperty(key: string): Properties {
		return this.getLocalValueByPath(this.localProperties, key);
	}

	getProperty(path: string): Properties {
		return (
			this.getLocalProperty(path) ??
			this.getValueByPath(this.properties, path)
		);
	}

	resolveVariable(path: string): ResolvedVariable | undefined {
		const trimmed = path.trim();
		// Existing autocomplete references use ".md/", while the documented
		// form uses ".md.". Both resolve through getProperty, so editing must
		// preserve the same compatibility.
		const fileMarkerIndex = trimmed.search(/\.md[./]/);
		let file: TFile | null;
		let propertyPath: string[];

		if (fileMarkerIndex >= 0) {
			const filePath = trimmed.slice(0, fileMarkerIndex + 3);
			const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
			file = abstractFile instanceof TFile ? abstractFile : null;
			propertyPath = trimmed.slice(fileMarkerIndex + 4).split(".");
		} else {
			file = this.app.workspace.getActiveFile();
			propertyPath = trimmed.split(".");
		}

		if (!file || propertyPath.some((key) => key.length === 0)) {
			return undefined;
		}

		const value = this.traversePath(
			this.getMarkdownProperties(file),
			propertyPath
		);
		if (value === undefined) {
			return undefined;
		}

		return { file, propertyPath, value };
	}

	async updateVariable(
		variable: ResolvedVariable,
		value: Exclude<Properties, undefined>
	): Promise<void> {
		const unsafeKeys = new Set(["__proto__", "prototype", "constructor"]);
		if (variable.propertyPath.some((key) => unsafeKeys.has(key))) {
			throw new Error("This property path cannot be edited safely.");
		}
		await this.app.fileManager.processFrontMatter(
			variable.file,
			(frontmatter: Record<string, unknown>) => {
				const currentValue = this.traversePath(
					frontmatter,
					variable.propertyPath
				);
				if (
					JSON.stringify(currentValue) !==
					JSON.stringify(variable.value)
				) {
					throw new Error(
						"The variable changed after the editor was opened. Reopen it and try again."
					);
				}

				let target = frontmatter;
				for (const key of variable.propertyPath.slice(0, -1)) {
					const child = target[key];
					if (
						child === null ||
						typeof child !== "object" ||
						Array.isArray(child)
					) {
						throw new Error("The variable path is no longer valid.");
					}
					target = child as Record<string, unknown>;
				}
				target[variable.propertyPath[variable.propertyPath.length - 1]] =
					value;
			}
		);
	}

	getLocalProperties() {
		return this.localProperties;
	}

	private getValueByPath(obj: Properties, path: string): Properties {
		const isFolder = !path.contains(".md");
		const keys: string[] = [];
		if (isFolder) {
			keys.push(...path.split("/"));
		} else {
			const [fileTreePath, propertyPath] = path.split(".md");
			if (fileTreePath) keys.push(...(fileTreePath + ".md").split("/"));
			if (propertyPath) keys.push(...propertyPath.slice(1).split("."));
		}
		return this.traversePath(obj, keys) ?? {};
	}

	private traversePath(obj: Properties, keys: string[]) {
		let result: Properties = obj;
		for (const key of keys) {
			if (
				result !== null &&
				result !== undefined &&
				typeof result === "object" &&
				!Array.isArray(result) &&
				key in result
			) {
				result = (result as Record<string, Properties>)[key];
			} else {
				return undefined;
			}
		}
		return result;
	}

	private getLocalValueByPath(
		localProperties: Properties,
		path: string
	): Properties {
		const keys = path.split(".");
		return this.traversePath(localProperties, keys);
	}

	updateLocalKeysAndAllVariableKeys() {
		this.localKeys = this.getAllPaths(this.getLocalProperties(), "", true);
		this.localKeysAndAllVariableKeys = [
			...this.localKeys,
			...this.getAllPaths(this.properties),
		];
	}

	getLocalKeysAndAllVariableKeys() {
		return this.localKeysAndAllVariableKeys;
	}

	private getAllPaths(
		obj: Properties,
		parentPath = "",
		local?: boolean
	): string[] {
		const isNestedProperty = parentPath.contains(".md/") || local;
		const separator = isNestedProperty ? "." : "/";
		let paths: string[] = [];

		for (const [key, value] of Object.entries(obj ?? {})) {
			const fullPath = parentPath
				? `${parentPath}${separator}${key}`
				: key;

			paths.push(fullPath);

			if (value !== null && typeof value === "object") {
				paths = [...paths, ...this.getAllPaths(value as Properties, fullPath, local)];
			}
		}
		return paths;
	}

	getPropertyPreview(path: string) {
		const value = this.getProperty(path);
		return value ? trancateString(stringifyIfObj(value), 50) : "no value";
	}
}
