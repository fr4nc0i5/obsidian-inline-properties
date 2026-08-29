import assert from "node:assert/strict";
import test from "node:test";
import type { App, FrontMatterCache, TFile } from "obsidian";
import VaultProperties from "../src/VaultProperties";

test("rebuilds local and vault values after the metadata cache becomes ready", () => {
	const file = { path: "Config.md" } as TFile;
	let frontmatter: FrontMatterCache | undefined;
	const app = {
		vault: {
			getMarkdownFiles: () => [file],
		},
		metadataCache: {
			getFileCache: () => ({ frontmatter }),
		},
		workspace: {
			getActiveFile: () => file,
		},
	} as unknown as App;
	const properties = new VaultProperties(app);

	assert.equal(properties.getProperty("REMOTE_IP"), undefined);
	assert.equal(properties.getProperty("Config.md/REMOTE_IP"), undefined);

	frontmatter = { REMOTE_IP: "192.0.2.10" };
	properties.rebuildIndex();

	assert.equal(
		properties.getProperty("Config.md/REMOTE_IP"),
		"192.0.2.10"
	);
	assert.equal(properties.getProperty("REMOTE_IP"), "192.0.2.10");
	assert.equal(properties.hasProperty("Config.md/REMOTE_IP"), true);
	assert.equal(properties.hasProperty("REMOTE_IP"), true);
});

test("does not resolve inherited object properties as frontmatter", () => {
	const file = { path: "Config.md" } as TFile;
	const frontmatter = { nested: {} } as FrontMatterCache;
	const app = {
		vault: {
			getMarkdownFiles: () => [file],
		},
		metadataCache: {
			getFileCache: () => ({ frontmatter }),
		},
		workspace: {
			getActiveFile: () => file,
		},
	} as unknown as App;
	const properties = new VaultProperties(app);

	for (const path of [
		"constructor",
		"nested.toString",
		"Config.md/constructor",
		"Config.md/nested.toString",
	]) {
		assert.equal(properties.hasProperty(path), false, path);
		assert.equal(properties.getProperty(path), undefined, path);
	}
});
