import assert from "node:assert/strict";
import test from "node:test";
import { shouldProcessRenderedTextNode } from "../src/editor/rendered-variable-policy";

interface ElementStub {
	tagName: string;
	parentElement: ElementStub | null;
}

const textNodeInside = (...tagNames: string[]): Node => {
	let parentElement: ElementStub | null = null;
	for (const tagName of [...tagNames].reverse()) {
		parentElement = { tagName, parentElement };
	}
	return { parentElement } as unknown as Node;
};

test("processes a live variable rendered inside a fenced code block", () => {
	const textNode = textNodeInside("CODE", "PRE", "DIV");
	assert.equal(shouldProcessRenderedTextNode(textNode), true);
});

test("processes a live variable rendered inside inline code", () => {
	const textNode = textNodeInside("CODE", "P", "DIV");
	assert.equal(shouldProcessRenderedTextNode(textNode), true);
});

test("ignores text in non-content elements", () => {
	for (const tagName of ["SCRIPT", "STYLE", "TEXTAREA"]) {
		const textNode = textNodeInside("SPAN", tagName, "DIV");
		assert.equal(
			shouldProcessRenderedTextNode(textNode),
			false,
			`${tagName} content should not be processed`
		);
	}
});
