import assert from "node:assert/strict";
import test from "node:test";
import {
	RENDERED_VARIABLE_SOURCE_ATTRIBUTE,
	restoreRenderedVariableSources,
} from "../src/editor/rendered-clipboard";

test("restores exact raw tokens in cloned rendered content", () => {
	const sources = ["{{  HOST  }}", "{{Config.md.server.port}}"];
	const replacements: string[] = [];
	const elements = sources.map((source) => ({
		getAttribute: (attribute: string) =>
			attribute === RENDERED_VARIABLE_SOURCE_ATTRIBUTE ? source : null,
		ownerDocument: {
			createTextNode: (text: string) => ({ text }),
		},
		replaceWith: (node: { text: string }) => replacements.push(node.text),
	}));
	const root = {
		querySelectorAll: () => elements,
	} as unknown as ParentNode;

	restoreRenderedVariableSources(root);

	assert.deepEqual(replacements, sources);
});
