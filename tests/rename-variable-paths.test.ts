import assert from "node:assert/strict";
import test from "node:test";
import { TFile, TFolder, Vault } from "obsidian";
import {
	getPathRename,
	replaceVariablePaths,
	rewriteVariablePathsInVault,
} from "../src/events/rename-variable-paths";

const createFile = (path: string) =>
	Object.assign(new TFile(), { path, extension: path.split(".").pop() });

const createFolder = (path: string) => Object.assign(new TFolder(), { path });

const rewrite = (file: TFile | TFolder, oldPath: string, text: string) => {
	const rename = getPathRename(file, oldPath);
	assert.ok(rename);
	return replaceVariablePaths(text, rename);
};

const renameFile = (oldPath: string, newPath: string, text: string) =>
	rewrite(createFile(newPath), oldPath, text);

const renameFolder = (oldPath: string, newPath: string, text: string) =>
	rewrite(createFolder(newPath), oldPath, text);

test("rewrites a renamed note's variables", () => {
	assert.equal(
		renameFile("A/Note.md", "A/Renamed.md", "x {{A/Note.md.title}} y"),
		"x {{A/Renamed.md.title}} y"
	);
});

test("rewrites a moved note's variables, including nested and slash forms", () => {
	assert.equal(
		renameFile(
			"A/Note.md",
			"B/Note.md",
			"{{A/Note.md.meta.author}} {{A/Note.md/tags}}"
		),
		"{{B/Note.md.meta.author}} {{B/Note.md/tags}}"
	);
});

test("does not touch paths that only share a prefix", () => {
	// `A.md.x.md` is its own note: the resolver splits on the last marker.
	const text = "{{A.md.x.md.p}} {{BA.md.x}} {{Other/A.md.x}} {{A.mdx}}";
	assert.equal(renameFile("A.md", "Z.md", text), text);
});

test("keeps whitespace inside the braces", () => {
	assert.equal(
		renameFile("Old.md", "New.md", "{{ Old.md.title }}"),
		"{{ New.md.title }}"
	);
});

test("leaves local variables alone", () => {
	const text = "{{title}} {{meta.author}}";
	assert.equal(renameFile("title.md", "other.md", text), text);
});

test("rewrites every note under a renamed folder", () => {
	assert.equal(
		renameFolder(
			"Projects/Old",
			"Projects/New",
			"{{Projects/Old/a.md.x}} {{Projects/Old/sub/b.md.y}} {{Projects/Older/c.md.z}}"
		),
		"{{Projects/New/a.md.x}} {{Projects/New/sub/b.md.y}} {{Projects/Older/c.md.z}}"
	);
});

test("ignores non-markdown renames", () => {
	assert.equal(getPathRename(createFile("img.png"), "old.png"), undefined);
	assert.equal(getPathRename(createFile("note.txt"), "note.md"), undefined);
});

test("writes only notes that reference the old path", async () => {
	const contents = new Map<string, string>([
		["uses.md", "{{Old.md.title}}"],
		["unrelated.md", "{{title}}"],
	]);
	const processed: string[] = [];
	const vault = {
		getMarkdownFiles: () => [...contents.keys()].map(createFile),
		cachedRead: async (file: TFile) => contents.get(file.path) ?? "",
		process: async (file: TFile, fn: (text: string) => string) => {
			processed.push(file.path);
			const updated = fn(contents.get(file.path) ?? "");
			contents.set(file.path, updated);
			return updated;
		},
	} as unknown as Vault;

	const changed = await rewriteVariablePathsInVault(
		vault,
		createFile("New.md"),
		"Old.md"
	);

	assert.equal(changed, 1);
	assert.deepEqual(processed, ["uses.md"]);
	assert.equal(contents.get("uses.md"), "{{New.md.title}}");
});
