import type LiveVariables from "src/main";
import { refreshAllLiveVariables } from "src/editor/live-variable-extension";
import {
	updateIndexAfterVaultDelete,
	updateIndexAfterVaultRename,
} from "./vault-file-index-change";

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
	});
