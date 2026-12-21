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

const createRenameApp = (files: TFile[], active?: TFile) => {
	// Mimics the cache not knowing a renamed path yet.
	const cachedPaths = new Map<string, FrontMatterCache>(
		files.map((file) => [file.path, { title: `from ${file.path}` }])
	);
	return {
		app: {
			vault: { getMarkdownFiles: () => files },
			metadataCache: {
				getFileCache: (file: TFile) => {
					const frontmatter = cachedPaths.get(file.path);
					return frontmatter ? { frontmatter } : null;
				},
			},
			workspace: { getActiveFile: () => active },
		} as unknown as App,
	};
};

test("keeps a renamed note's values before the metadata cache catches up", () => {
	const file = { path: "Config.md", extension: "md" } as TFile;
	const { app } = createRenameApp([file], file);
	const properties = new VaultProperties(app);

	file.path = "Settings.md";
	properties.renameFile(file, "Config.md");

	assert.equal(properties.getProperty("Settings.md.title"), "from Config.md");
	assert.equal(properties.getProperty("Config.md.title"), undefined);
	assert.equal(properties.getProperty("title"), "from Config.md");
});

test("keeps values of every note in a renamed folder", () => {
	const a = { path: "Old/a.md", extension: "md" } as TFile;
	const b = { path: "Old/sub/b.md", extension: "md" } as TFile;
	const other = { path: "Older/c.md", extension: "md" } as TFile;
	const { app } = createRenameApp([a, b, other]);
	const properties = new VaultProperties(app);

	a.path = "New/a.md";
	b.path = "New/sub/b.md";
	properties.renameFolder("Old");

	assert.equal(properties.getProperty("New/a.md.title"), "from Old/a.md");
	assert.equal(properties.getProperty("New/sub/b.md.title"), "from Old/sub/b.md");
	assert.equal(properties.getProperty("Older/c.md.title"), "from Older/c.md");
	assert.equal(properties.getProperty("Old/a.md.title"), undefined);
});
