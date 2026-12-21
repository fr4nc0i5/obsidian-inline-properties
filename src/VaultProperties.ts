import { App, FrontMatterCache, TFile } from "obsidian";
import { stringifyIfObj, trancateString } from "./utils";

export type Properties = Record<string, unknown> | string | number | boolean | null | unknown[] | undefined;

export interface ResolvedVariable {
	file: TFile;
	propertyPath: string[];
	value: Properties;
}

interface IndexedFile {
	file: TFile;
	properties: Properties;
	candidateKeys: string[];
	propertyCount: number;
}

interface ParsedVaultReference {
	filePath: string;
	propertyPath: string[];
}

const hasVariableValue = (value: Properties): boolean => {
	if (value === undefined || value === null) {
		return false;
	}
	return typeof value !== "object" || Array.isArray(value);
};

export default class VaultProperties {
	private app: App;
	private files = new Map<string, IndexedFile>();
	private vaultCandidateKeys = new Set<string>();
	private indexedPropertyCount = 0;
	private localProperties: Properties;
	private localFilePath: string | undefined;
	private localKeys = new Set<string>();
	private localCandidateKeys: string[] = [];

	constructor(app: App) {
		this.app = app;
		this.rebuildIndex();
	}

	rebuildIndex() {
		this.files.clear();
		this.vaultCandidateKeys.clear();
		this.indexedPropertyCount = 0;
		for (const file of this.app.vault.getMarkdownFiles()) {
			this.indexFile(file);
		}
		this.updateLocalProperties();
	}

	propertyChanged = (
		file: TFile,
		newProperties: FrontMatterCache | undefined
	) =>
		JSON.stringify(this.files.get(file.path)?.properties ?? {}) !==
		JSON.stringify(newProperties ?? {});

	updateFile(file: TFile) {
		this.removeFile(file.path);
		this.indexFile(file);
		if (this.app.workspace.getActiveFile()?.path === file.path) {
			this.updateLocalProperties(file);
		}
	}

	removeFile(filePath: string) {
		const indexedFile = this.files.get(filePath);
		if (!indexedFile) {
			return;
		}
		for (const key of indexedFile.candidateKeys) {
			this.vaultCandidateKeys.delete(key);
		}
		this.indexedPropertyCount -= indexedFile.propertyCount;
		this.files.delete(filePath);
		if (this.localFilePath === filePath) {
			this.localProperties = undefined;
			this.localFilePath = undefined;
			this.localKeys.clear();
			this.localCandidateKeys = [];
		}
	}

	renameFile(file: TFile, oldPath: string) {
		const previousProperties = this.files.get(oldPath)?.properties;
		this.removeFile(oldPath);
		if (file.extension !== "md") {
			return;
		}
		// A rename never changes content, and Obsidian fires no metadata
		// "changed" event for it. The cache may not hold the new path yet, so
		// keep the properties already indexed under the old path.
		const properties = this.app.metadataCache.getFileCache(file)
			? this.getMarkdownProperties(file)
			: previousProperties ?? {};
		this.indexFile(file, properties);
		if (this.app.workspace.getActiveFile()?.path === file.path) {
			this.updateLocalProperties(file, properties);
		}
	}

	renameFolder(oldFolderPath: string) {
		const oldPrefix = `${oldFolderPath}/`;
		// The TFile objects already carry their new paths; the Map keys don't.
		const moved = [...this.files.entries()].filter(([path]) =>
			path.startsWith(oldPrefix)
		);
		for (const [oldPath, { file }] of moved) {
			this.renameFile(file, oldPath);
		}
	}

	updateLocalProperties(file?: TFile, properties?: Properties) {
		const activeFile = file ?? this.app.workspace.getActiveFile();
		this.localFilePath = activeFile?.path;
		this.localProperties = activeFile
			? properties ?? this.getMarkdownProperties(activeFile)
			: undefined;
		this.localKeys.clear();
		this.localCandidateKeys = [];

		this.walkProperties(this.localProperties, (propertyPath, value) => {
			const key = propertyPath.join(".");
			this.localKeys.add(key);
			if (hasVariableValue(value)) {
				this.localCandidateKeys.push(key);
			}
		});
	}

	getLocalProperty(key: string): Properties {
		return this.traversePath(this.localProperties, key.split("."));
	}

	getProperty(path: string): Properties {
		const localProperty = this.getLocalProperty(path);
		if (localProperty !== undefined && localProperty !== null) {
			return localProperty;
		}
		const reference = this.parseVaultReference(path);
		if (!reference) {
			return undefined;
		}
		return this.traversePath(
			this.files.get(reference.filePath)?.properties,
			reference.propertyPath
		);
	}

	hasProperty(path: string): boolean {
		const trimmed = path.trim();
		if (this.localKeys.has(trimmed)) {
			return true;
		}
		const reference = this.parseVaultReference(trimmed);
		if (!reference) {
			return false;
		}
		return this.hasPath(
			this.files.get(reference.filePath)?.properties,
			reference.propertyPath
		);
	}

	resolveVariable(path: string): ResolvedVariable | undefined {
		const trimmed = path.trim();
		const reference = this.parseVaultReference(trimmed);
		if (reference) {
			const indexedFile = this.files.get(reference.filePath);
			const value = this.traversePath(
				indexedFile?.properties,
				reference.propertyPath
			);
			if (!indexedFile || value === undefined) {
				return undefined;
			}
			return {
				file: indexedFile.file,
				propertyPath: reference.propertyPath,
				value,
			};
		}

		const file = this.app.workspace.getActiveFile();
		const propertyPath = trimmed.split(".");
		if (!file || propertyPath.some((property) => property.length === 0)) {
			return undefined;
		}
		const value = this.traversePath(
			this.getMarkdownProperties(file),
			propertyPath
		);
		return value === undefined ? undefined : { file, propertyPath, value };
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

	getVariableCandidateKeys(): string[] {
		return [...this.localCandidateKeys, ...this.vaultCandidateKeys];
	}

	getIndexedPathCount(): number {
		return this.localKeys.size + this.indexedPropertyCount;
	}

	getPropertyPreview(path: string) {
		const value = this.getProperty(path);
		return value ? trancateString(stringifyIfObj(value), 50) : "no value";
	}

	private indexFile(
		file: TFile,
		properties: Properties = this.getMarkdownProperties(file)
	) {
		if (this.files.has(file.path)) {
			this.removeFile(file.path);
		}
		const candidateKeys: string[] = [];
		let propertyCount = 0;

		this.walkProperties(properties, (propertyPath, value) => {
			propertyCount++;
			if (hasVariableValue(value)) {
				const key = `${file.path}/${propertyPath.join(".")}`;
				candidateKeys.push(key);
				this.vaultCandidateKeys.add(key);
			}
		});
		this.indexedPropertyCount += propertyCount;
		this.files.set(file.path, {
			file,
			properties,
			candidateKeys,
			propertyCount,
		});
	}

	private walkProperties(
		properties: Properties,
		visit: (propertyPath: string[], value: Properties) => void,
		parentPath: string[] = []
	) {
		if (
			properties === null ||
			properties === undefined ||
			typeof properties !== "object" ||
			Array.isArray(properties)
		) {
			return;
		}

		for (const [property, value] of Object.entries(properties)) {
			const propertyPath = [...parentPath, property];
			visit(propertyPath, value as Properties);
			if (
				value !== null &&
				typeof value === "object" &&
				!Array.isArray(value)
			) {
				this.walkProperties(value as Properties, visit, propertyPath);
			}
		}
	}

	private getMarkdownProperties(file: TFile): Properties {
		return this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
	}

	private parseVaultReference(path: string): ParsedVaultReference | undefined {
		const markerIndex = Math.max(
			path.lastIndexOf(".md."),
			path.lastIndexOf(".md/")
		);
		if (markerIndex < 0) {
			return undefined;
		}
		const propertyPath = path.slice(markerIndex + 4).split(".");
		if (propertyPath.some((key) => !key)) {
			return undefined;
		}
		return {
			filePath: path.slice(0, markerIndex + 3),
			propertyPath,
		};
	}

	private hasPath(obj: Properties, keys: string[]): boolean {
		let result: Properties = obj;
		for (const key of keys) {
			if (
				result === null ||
				result === undefined ||
				typeof result !== "object" ||
				Array.isArray(result) ||
				!Object.prototype.hasOwnProperty.call(result, key)
			) {
				return false;
			}
			result = (result as Record<string, Properties>)[key];
		}
		return true;
	}

	private traversePath(obj: Properties, keys: string[]): Properties {
		let result: Properties = obj;
		for (const key of keys) {
			if (
				result !== null &&
				result !== undefined &&
				typeof result === "object" &&
				!Array.isArray(result) &&
				Object.prototype.hasOwnProperty.call(result, key)
			) {
				result = (result as Record<string, Properties>)[key];
			} else {
				return undefined;
			}
		}
		return result;
	}
}
