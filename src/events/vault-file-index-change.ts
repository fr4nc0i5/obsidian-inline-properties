import { TAbstractFile, TFile, TFolder } from "obsidian";
import type LiveVariables from "src/main";

export const updateIndexAfterVaultDelete = (
	plugin: LiveVariables,
	file: TAbstractFile
): boolean => {
	if (file instanceof TFolder) {
		// Obsidian emits a single TFolder event for folder operations. Every
		// descendant path may have disappeared, so rebuild the path-keyed index.
		plugin.vaultProperties.rebuildIndex();
		return true;
	}
	if (file instanceof TFile && file.extension === "md") {
		plugin.vaultProperties.removeFile(file.path);
		return true;
	}
	return false;
};

export const updateIndexAfterVaultRename = (
	plugin: LiveVariables,
	file: TAbstractFile,
	oldPath: string
): boolean => {
	if (file instanceof TFolder) {
		// Descendant TFile objects now have new paths while the Map and candidate
		// keys still use the old prefix. Move each entry, keeping its properties,
		// because the metadata cache may not have caught up with the new paths.
		plugin.vaultProperties.renameFolder(oldPath);
		return true;
	}
	if (
		file instanceof TFile &&
		(file.extension === "md" || oldPath.toLowerCase().endsWith(".md"))
	) {
		plugin.vaultProperties.renameFile(file, oldPath);
		return true;
	}
	return false;
};
