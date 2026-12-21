import { Notice } from "obsidian";
import type LiveVariables from "src/main";
import { refreshAllLiveVariables } from "src/editor/live-variable-extension";
import {
	updateIndexAfterVaultDelete,
	updateIndexAfterVaultRename,
} from "./vault-file-index-change";
import { rewriteVariablePathsInVault } from "./rename-variable-paths";

export const vaultDeleteEvent = (plugin: LiveVariables) =>
	plugin.app.vault.on("delete", (file) => {
		if (updateIndexAfterVaultDelete(plugin, file)) {
			refreshAllLiveVariables(plugin);
		}
	});

export const vaultRenameEvent = (plugin: LiveVariables) =>
	plugin.app.vault.on("rename", (file, oldPath) => {
		if (updateIndexAfterVaultRename(plugin, file, oldPath)) {
			refreshAllLiveVariables(plugin);
		}
		if (plugin.settings.updateVariablePathsOnRename) {
			void updateVariablePathsAfterRename(plugin, file, oldPath);
		}
	});

const updateVariablePathsAfterRename = async (
	plugin: LiveVariables,
	file: Parameters<typeof rewriteVariablePathsInVault>[1],
	oldPath: string
) => {
	try {
		const changedNotes = await rewriteVariablePathsInVault(
			plugin.app.vault,
			file,
			oldPath
		);
		if (changedNotes > 0) {
			new Notice(
				`Inline Properties: updated variable paths in ${changedNotes} note${changedNotes === 1 ? "" : "s"}.`
			);
			refreshAllLiveVariables(plugin);
		}
	} catch (error) {
		console.error("Inline Properties: failed to update variable paths", error);
	}
};
