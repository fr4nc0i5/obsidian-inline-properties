import { Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import VaultProperties from "../VaultProperties";
import {
	getLiveVariableClipboardText,
	isKnownVariable,
	liveVariableRegex,
} from "./live-variable-shared";

export const hasKnownLiveVariable = (
	text: string,
	vaultProperties: VaultProperties
): boolean => {
	liveVariableRegex.lastIndex = 0;
	let match: RegExpExecArray | null;
	while ((match = liveVariableRegex.exec(text)) !== null) {
		if (isKnownVariable(match[1], vaultProperties)) {
			return true;
		}
	}
	return false;
};

export const getCodeBlockClipboardText = (
	source: string,
	copyResolvedValues: boolean,
	vaultProperties: VaultProperties
): string =>
	getLiveVariableClipboardText(
		source,
		copyResolvedValues,
		vaultProperties
	);

interface OpeningFence {
	fence: string;
	quoteDepth: number;
	minimumIndent: number;
	maximumIndent: number;
}

const getIndentColumns = (whitespace: string): number => {
	let columns = 0;
	for (const character of whitespace) {
		columns += character === "\t" ? 4 - (columns % 4) : 1;
	}
	return columns;
};

const consumeQuotePrefix = (
	prefix: string
): { quoteDepth: number; remainder: string } => {
	let quoteDepth = 0;
	let remainder = prefix;
	while (true) {
		const match = remainder.match(/^([ \t]*)>[ \t]?/);
		if (!match || getIndentColumns(match[1]) > 3) break;
		quoteDepth += 1;
		remainder = remainder.slice(match[0].length);
	}
	return { quoteDepth, remainder };
};

const getOpeningFence = (line: string): OpeningFence | undefined => {
	const fenceMatch = /(`{3,}|~{3,})/.exec(line);
	if (!fenceMatch) return undefined;

	const container = consumeQuotePrefix(line.slice(0, fenceMatch.index));
	let remainder = container.remainder;
	let explicitListIndent = 0;
	while (true) {
		const list = remainder.match(
			/^([ \t]*)(?:[-+*]|\d{1,9}[.)])([ \t]+)/
		);
		if (!list || getIndentColumns(list[1]) > 3) break;
		explicitListIndent +=
			getIndentColumns(list[1]) +
			(list[0].length - list[1].length - list[2].length) +
			getIndentColumns(list[2]);
		remainder = remainder.slice(list[0].length);
	}
	if (!/^[ \t]*$/.test(remainder)) return undefined;

	const openingIndent = getIndentColumns(remainder);
	const minimumIndent =
		explicitListIndent > 0
			? explicitListIndent
			: Math.max(0, openingIndent - 3);
	return {
		fence: fenceMatch[1],
		quoteDepth: container.quoteDepth,
		minimumIndent,
		maximumIndent: minimumIndent + 3,
	};
};

const hasMatchingClosingPrefix = (
	prefix: string,
	opening: OpeningFence
): boolean => {
	const container = consumeQuotePrefix(prefix);
	if (
		container.quoteDepth !== opening.quoteDepth ||
		!/^[ \t]*$/.test(container.remainder)
	) {
		return false;
	}
	const indent = getIndentColumns(container.remainder);
	return (
		indent >= opening.minimumIndent && indent <= opening.maximumIndent
	);
};

/**
 * Returns the same raw fenced-code body that Obsidian's Live Preview copy
 * flair owns internally. The opening line is known from the flair widget's
 * CodeMirror position, so only the matching closing fence must be located.
 */
export const getFencedCodeBlockSource = (
	document: Text,
	openingLineNumber: number
): string | undefined => {
	if (openingLineNumber < 1 || openingLineNumber > document.lines) {
		return undefined;
	}
	const openingFence = getOpeningFence(
		document.line(openingLineNumber).text
	);
	if (!openingFence) return undefined;

	const fenceCharacter = openingFence.fence[0];
	const closingFence = new RegExp(
		`${fenceCharacter}{${openingFence.fence.length},}[ \\t]*$`
	);
	let closingLineNumber: number | undefined;
	for (
		let lineNumber = openingLineNumber + 1;
		lineNumber <= document.lines;
		lineNumber += 1
	) {
		const line = document.line(lineNumber).text;
		const match = closingFence.exec(line);
		if (
			match &&
			hasMatchingClosingPrefix(
				line.slice(0, match.index),
				openingFence
			)
		) {
			closingLineNumber = lineNumber;
			break;
		}
	}
	if (closingLineNumber === undefined) return undefined;

	const firstBodyLine = openingLineNumber + 1;
	if (firstBodyLine >= closingLineNumber) return "";
	const from = document.line(firstBodyLine).from;
	const to = document.line(closingLineNumber - 1).to;
	let source = document.sliceString(from, to);
	if (source.endsWith("\n")) {
		source = source.slice(0, -1);
	}
	return source;
};

export const getLivePreviewCodeBlockSource = (
	view: EditorView,
	flair: HTMLElement
): string | undefined => {
	try {
		const position = view.posAtDOM(flair);
		const openingLine = view.state.doc.lineAt(position).number;
		return getFencedCodeBlockSource(view.state.doc, openingLine);
	} catch {
		return undefined;
	}
};
