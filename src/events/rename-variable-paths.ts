import { TAbstractFile, TFile, TFolder, Vault } from "obsidian";
import { liveVariableRegex } from "src/editor/live-variable-shared";

interface PathRename {
	oldPath: string;
	newPath: string;
	isFolder: boolean;
}

export const getPathRename = (
	file: TAbstractFile,
	oldPath: string
): PathRename | undefined => {
	if (file instanceof TFolder) {
		return { oldPath, newPath: file.path, isFolder: true };
	}
	if (
		file instanceof TFile &&
		file.extension === "md" &&
		oldPath.toLowerCase().endsWith(".md")
	) {
		return { oldPath, newPath: file.path, isFolder: false };
	}
	return undefined;
};

/**
 * Splits a variable into its note path and the rest, using the same rule as
 * `VaultProperties.parseVaultReference` (last `.md.` or `.md/` marker).
 */
const splitNotePath = (variable: string) => {
	const markerIndex = Math.max(
		variable.lastIndexOf(".md."),
		variable.lastIndexOf(".md/")
	);
	if (markerIndex < 0) return undefined;
	return {
		notePath: variable.slice(0, markerIndex + 3),
		rest: variable.slice(markerIndex + 3),
	};
};

const renamePath = (notePath: string, rename: PathRename) => {
	if (rename.isFolder) {
		const oldPrefix = `${rename.oldPath}/`;
		return notePath.startsWith(oldPrefix)
			? `${rename.newPath}/${notePath.slice(oldPrefix.length)}`
			: undefined;
	}
	return notePath === rename.oldPath ? rename.newPath : undefined;
};

export const replaceVariablePaths = (
	text: string,
	rename: PathRename
): string =>
	text.replace(liveVariableRegex, (token: string, content: string) => {
		const variable = content.trim();
		const parts = splitNotePath(variable);
		if (!parts) return token;
		const newNotePath = renamePath(parts.notePath, rename);
		if (newNotePath === undefined) return token;
		return token.replace(variable, newNotePath + parts.rest);
	});

/**
 * Rewrites variable tokens in every markdown note that references the old
 * path. Returns the number of notes changed.
 */
export const rewriteVariablePathsInVault = async (
	vault: Vault,
	file: TAbstractFile,
	oldPath: string
): Promise<number> => {
	const rename = getPathRename(file, oldPath);
	if (!rename) return 0;

	let changedNotes = 0;
	for (const note of vault.getMarkdownFiles()) {
		// Cheap pre-filter before the atomic read-modify-write.
		const content = await vault.cachedRead(note);
		if (!content.includes(rename.oldPath)) continue;

		let changed = false;
		await vault.process(note, (text) => {
			const updated = replaceVariablePaths(text, rename);
			changed = updated !== text;
			return updated;
		});
		if (changed) changedNotes++;
	}
	return changedNotes;
};
