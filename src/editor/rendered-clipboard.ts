import type LiveVariables from "../main";

export const RENDERED_VARIABLE_SOURCE_ATTRIBUTE = "data-lv-source";

const renderedVariableSelector = `[${RENDERED_VARIABLE_SOURCE_ATTRIBUTE}]`;

const closestRenderedVariable = (node: Node): HTMLElement | null => {
	const element =
		node.nodeType === Node.ELEMENT_NODE
			? (node as Element)
			: node.parentElement;
	return element?.closest<HTMLElement>(renderedVariableSelector) ?? null;
};

/** Replaces decorated variable elements in a cloned DOM tree with raw tokens. */
export const restoreRenderedVariableSources = (root: ParentNode) => {
	root.querySelectorAll<HTMLElement>(renderedVariableSelector).forEach(
		(element) => {
			const source = element.getAttribute(
				RENDERED_VARIABLE_SOURCE_ATTRIBUTE
			);
			if (source !== null) {
				element.replaceWith(
				element.ownerDocument.createTextNode(source)
			);
			}
		}
	);
};

const cloneRawSelectionRange = (range: Range): DocumentFragment => {
	const expanded = range.cloneRange();
	const startVariable = closestRenderedVariable(expanded.startContainer);
	const endVariable = closestRenderedVariable(expanded.endContainer);

	// A rendered value and its raw token have no useful character-by-character
	// mapping. Selecting any part of the value therefore copies the whole token.
	if (startVariable) {
		expanded.setStartBefore(startVariable);
	}
	if (endVariable) {
		expanded.setEndAfter(endVariable);
	}

	const fragment = expanded.cloneContents();
	restoreRenderedVariableSources(fragment);
	return fragment;
};

const selectionContainsRenderedVariable = (selection: Selection): boolean => {
	for (let index = 0; index < selection.rangeCount; index += 1) {
		const range = selection.getRangeAt(index);
		if (range.collapsed) continue;
		const root = range.commonAncestorContainer;
		const container =
			root.nodeType === Node.ELEMENT_NODE
				? (root as Element)
				: root.parentElement;
		if (!container) continue;
		if (closestRenderedVariable(range.startContainer)) return true;
		if (closestRenderedVariable(range.endContainer)) return true;
		for (const element of Array.from(
			container.querySelectorAll<HTMLElement>(renderedVariableSelector)
		)) {
			if (range.intersectsNode(element)) return true;
		}
	}
	return false;
};

export interface RenderedClipboardPayload {
	text: string;
	html: string;
}

export const getRawRenderedClipboardPayload = (
	selection: Selection,
	document: Document
): RenderedClipboardPayload | undefined => {
	if (
		selection.rangeCount === 0 ||
		selection.isCollapsed ||
		!selectionContainsRenderedVariable(selection)
	) {
		return undefined;
	}

	const container = document.createElement("div");
	for (let index = 0; index < selection.rangeCount; index += 1) {
		const range = selection.getRangeAt(index);
		if (range.collapsed) continue;
		if (container.childNodes.length > 0) {
			container.appendChild(document.createElement("br"));
		}
		container.appendChild(cloneRawSelectionRange(range));
	}

	container.style.position = "fixed";
	container.style.insetInlineStart = "-100000px";
	container.style.top = "0";
	container.style.pointerEvents = "none";
	document.body.appendChild(container);
	const text = container.innerText || container.textContent || "";
	container.remove();

	return { text, html: container.innerHTML };
};

/** Handles copy from rendered Markdown when raw variable syntax is requested. */
export const handleRenderedLiveVariableCopy = (
	event: ClipboardEvent,
	plugin: LiveVariables
) => {
	if (plugin.settings.copyResolvedValues || !event.clipboardData) {
		return;
	}
	const target = event.target as Node | null;
	const currentTarget = event.currentTarget as Document | null;
	const document =
		target?.nodeType === Node.DOCUMENT_NODE
			? (target as Document)
			: target?.ownerDocument ?? currentTarget;
	const selection = document?.getSelection();
	if (!document || !selection) return;

	const payload = getRawRenderedClipboardPayload(selection, document);
	if (!payload) return;

	event.preventDefault();
	event.stopImmediatePropagation();
	event.clipboardData.setData("text/plain", payload.text);
	event.clipboardData.setData("text/html", payload.html);
};
