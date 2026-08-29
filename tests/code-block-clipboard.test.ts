import assert from "node:assert/strict";
import test from "node:test";
import { Text } from "@codemirror/state";
import VaultProperties from "../src/VaultProperties";
import {
	getFencedCodeBlockSource,
	getCodeBlockClipboardText,
	hasKnownLiveVariable,
} from "../src/editor/code-block-clipboard";

const createProperties = (
	values: Record<string, unknown>
): VaultProperties =>
	({
		hasProperty: (path: string) =>
			Object.prototype.hasOwnProperty.call(values, path),
		getProperty: (path: string) => values[path],
	} as VaultProperties);

test("copies resolved values from a rendered code block", () => {
	const properties = createProperties({
		HOST: "example.test",
		PORT: 443,
	});
	const source = "curl https://{{ HOST }}:{{PORT}}/\n{{UNKNOWN}}";

	assert.equal(hasKnownLiveVariable(source, properties), true);
	assert.equal(
		getCodeBlockClipboardText(source, true, properties),
		"curl https://example.test:443/\n{{UNKNOWN}}"
	);
});

test("copies exact code-block source when resolved copying is disabled", () => {
	const properties = createProperties({ HOST: "example.test" });
	const source = "  {{  HOST  }}\n\t{{UNKNOWN}}\n";

	assert.equal(
		getCodeBlockClipboardText(source, false, properties),
		source
	);
});

test("copies scalar, collection, and nested-reference values consistently", () => {
	const properties = createProperties({
		STRING: "text",
		NUMBER: 42,
		BOOLEAN: false,
		LIST: ["a", "b"],
		OBJECT: { enabled: true },
		"Notes/Config.md.server.host": "nested.example",
	});
	const source = [
		"{{STRING}}",
		"{{NUMBER}}",
		"{{BOOLEAN}}",
		"{{LIST}}",
		"{{OBJECT}}",
		"{{Notes/Config.md.server.host}}",
	].join(" | ");

	assert.equal(
		getCodeBlockClipboardText(source, true, properties),
		"text | 42 | false | [\"a\",\"b\"] | {\"enabled\":true} | nested.example"
	);
	assert.equal(
		getCodeBlockClipboardText(source, false, properties),
		source
	);
});

test("does not claim code blocks without known live variables", () => {
	const properties = createProperties({ HOST: "example.test" });

	assert.equal(hasKnownLiveVariable("const x = 1;", properties), false);
	assert.equal(hasKnownLiveVariable("{{UNKNOWN}}", properties), false);
});

test("reads the exact body behind a Live Preview code-block flair", () => {
	const document = Text.of([
		"before",
		"```shell",
		"curl https://{{ HOST }}",
		"echo done",
		"```",
		"after",
	]);

	assert.equal(
		getFencedCodeBlockSource(document, 2),
		"curl https://{{ HOST }}\necho done"
	);
});

test("supports tilde fences and nested Markdown containers", () => {
	const blockquote = Text.of([
		"> ~~~~js",
		"> const host = \"{{HOST}}\";",
		"> ~~~~",
	]);
	const indentedList = Text.of([
		"- item",
		"  ```sh",
		"  echo {{HOST}}",
		"  ````",
	]);

	assert.equal(
		getFencedCodeBlockSource(blockquote, 1),
		"> const host = \"{{HOST}}\";"
	);
	assert.equal(
		getFencedCodeBlockSource(indentedList, 2),
		"  echo {{HOST}}"
	);
});

test("ignores shorter and non-container fence-like code lines", () => {
	const document = Text.of([
		"````txt",
		"```",
		"value ````,",
		"content",
		"`````",
	]);

	assert.equal(
		getFencedCodeBlockSource(document, 1),
		"```\nvalue ````,\ncontent"
	);
});

test("rejects indented and quoted pseudo-closers in a top-level block", () => {
	const document = Text.of([
		"```text",
		"{{HOST}}",
		"    ```",
		"> ```",
		"still code",
		"```",
	]);

	assert.equal(
		getFencedCodeBlockSource(document, 1),
		"{{HOST}}\n    ```\n> ```\nstill code"
	);
});

test("requires a closing fence to remain in the opening blockquote", () => {
	const document = Text.of([
		"> ```text",
		"> {{HOST}}",
		"```",
		"> still code",
		"> ```",
	]);

	assert.equal(
		getFencedCodeBlockSource(document, 1),
		"> {{HOST}}\n```\n> still code"
	);
});

test("matches Obsidian's trailing-newline and invalid-block behavior", () => {
	const trailingBlank = Text.of(["```", "value", "", "```"]);
	const empty = Text.of(["```", "```"]);
	const unterminated = Text.of(["```", "value"]);

	assert.equal(getFencedCodeBlockSource(trailingBlank, 1), "value");
	assert.equal(getFencedCodeBlockSource(empty, 1), "");
	assert.equal(getFencedCodeBlockSource(unterminated, 1), undefined);
	assert.equal(getFencedCodeBlockSource(empty, 0), undefined);
});
