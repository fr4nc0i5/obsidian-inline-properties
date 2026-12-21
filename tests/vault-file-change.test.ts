import assert from "node:assert/strict";
import test from "node:test";
import { TFolder } from "obsidian";
import type LiveVariables from "../src/main";
import {
	updateIndexAfterVaultDelete,
	updateIndexAfterVaultRename,
} from "../src/events/vault-file-index-change";

const createPlugin = () => {
	let rebuilds = 0;
	const renamedFolders: string[] = [];
	const plugin = {
		vaultProperties: {
			rebuildIndex: () => rebuilds++,
			renameFolder: (oldPath: string) => renamedFolders.push(oldPath),
			removeFile: () => assert.fail("folder delete used file removal"),
			renameFile: () => assert.fail("folder rename used file remapping"),
		},
	} as unknown as LiveVariables;
	return {
		plugin,
		getRebuilds: () => rebuilds,
		getRenamedFolders: () => renamedFolders,
	};
};

test("moves descendant paths after a folder rename", () => {
	const { plugin, getRebuilds, getRenamedFolders } = createPlugin();
	const folder = new TFolder();
	folder.path = "Projects/New";

	const changed = updateIndexAfterVaultRename(
		plugin,
		folder,
		"Projects/Old"
	);

	assert.equal(changed, true);
	assert.equal(getRebuilds(), 0);
	assert.deepEqual(getRenamedFolders(), ["Projects/Old"]);
});

test("removes descendant paths after a folder delete", () => {
	const { plugin, getRebuilds } = createPlugin();
	const folder = new TFolder();
	folder.path = "Projects/Old";

	const changed = updateIndexAfterVaultDelete(plugin, folder);

	assert.equal(changed, true);
	assert.equal(getRebuilds(), 1);
});
