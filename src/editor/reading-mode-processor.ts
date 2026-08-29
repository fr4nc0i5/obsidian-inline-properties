import {
	MarkdownPostProcessorContext,
	MarkdownRenderChild,
	Notice,
} from "obsidian";
import { EditorView } from "@codemirror/view";
import LiveVariables from "../main";
import {
	isKnownVariable,
	liveVariableRegex,
	resolveLiveVariableValue,
} from "./live-variable-shared";
import { openVariableEditor } from "./edit-variable-modal";
import { shouldProcessRenderedTextNode } from "./rendered-variable-policy";
import {
	getCodeBlockClipboardText,
	getLivePreviewCodeBlockSource,
	hasKnownLiveVariable,
} from "./code-block-clipboard";
import {
	RENDERED_VARIABLE_SOURCE_ATTRIBUTE,
	restoreRenderedVariableSources,
} from "./rendered-clipboard";

const codeBlockSources = new WeakMap<HTMLElement, string>();

const getCodeBlocks = (el: HTMLElement): HTMLElement[] => {
	const codeBlocks = Array.from(
		el.querySelectorAll<HTMLElement>("pre > code")
	);
	if (el.matches("pre > code")) {
		codeBlocks.unshift(el);
	}
	return codeBlocks;
};

const captureCodeBlockSources = (
	el: HTMLElement,
	plugin: LiveVariables
) => {
	for (const code of getCodeBlocks(el)) {
		// A renderer may reuse a code element. Only treat its current text as
		// source while it has not yet been decorated with live-variable spans.
		if (code.querySelector("[data-lv-variable]")) {
			continue;
		}
		const source = code.textContent ?? "";
		if (hasKnownLiveVariable(source, plugin.vaultProperties)) {
			codeBlockSources.set(code, source);
		}
	}
};

const findCodeBlockForButton = (
	button: Element
): HTMLElement | undefined => {
	const container = button.closest("pre, .el-pre");
	return container?.querySelector<HTMLElement>("code") ?? undefined;
};

export const handleCodeBlockCopy = (
	event: MouseEvent,
	plugin: LiveVariables,
	view?: EditorView
) => {
	const target = event.target as Element | null;
	const flair = target?.closest<HTMLElement>(".code-block-flair");
	const button = target?.closest<HTMLElement>(".copy-code-button");
	if (!flair && !button) return;

	let rawSource: string | undefined;
	let ownerDocument: Document;
	if (flair && view) {
		rawSource = getLivePreviewCodeBlockSource(view, flair);
		ownerDocument = flair.ownerDocument;
	} else if (button) {
		const code = findCodeBlockForButton(button);
		if (!code) return;
		const source = codeBlockSources.get(code);
		const renderedVariable = code.querySelector(
			`[${RENDERED_VARIABLE_SOURCE_ATTRIBUTE}]`
		);
		if (source === undefined && !renderedVariable) return;
		rawSource = source ?? (() => {
			const clone = code.cloneNode(true) as HTMLElement;
			restoreRenderedVariableSources(clone);
			return clone.textContent ?? "";
		})();
		ownerDocument = code.ownerDocument;
	} else {
		return;
	}
	if (rawSource === undefined) return;
	if (!hasKnownLiveVariable(rawSource, plugin.vaultProperties)) return;

	const clipboard = ownerDocument.defaultView?.navigator.clipboard;
	if (!clipboard) {
		return;
	}

	event.preventDefault();
	event.stopImmediatePropagation();
	const text = getCodeBlockClipboardText(
		rawSource,
		plugin.settings.copyResolvedValues,
		plugin.vaultProperties
	);
	void clipboard.writeText(text).catch(() => {
		new Notice("Unable to copy the code block to the clipboard.");
	});
};

const configureVariableElement = (
	span: HTMLElement,
	content: string,
	source: string,
	plugin: LiveVariables
) => {
	span.classList.add("lv-live-variable");
	span.dataset.lvVariable = content.trim();
	span.setAttribute(RENDERED_VARIABLE_SOURCE_ATTRIBUTE, source);
	span.tabIndex = 0;
	span.setAttribute("role", "button");
	span.setAttribute("aria-label", `Edit variable ${content.trim()}`);
	const openEditor = () => openVariableEditor(plugin, content);
	span.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		openEditor();
	});
	span.addEventListener("keydown", (event) => {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			openEditor();
		}
	});
};

export const refreshRenderedLiveVariablesInElement = (
	el: HTMLElement,
	plugin: LiveVariables
) => {
	el.querySelectorAll<HTMLElement>("[data-lv-variable]").forEach((span) => {
		const content = span.dataset.lvVariable;
		if (!content) return;
		const value = resolveLiveVariableValue(content, plugin.vaultProperties);
		if (value === undefined) {
			const source = span.getAttribute(
				RENDERED_VARIABLE_SOURCE_ATTRIBUTE
			) ?? `{{${content}}}`;
			span.replaceWith(el.ownerDocument.createTextNode(source));
			return;
		}
		if (span.textContent !== value) {
			span.textContent = value;
		}
		span.classList.toggle("lv-live-text", plugin.settings.highlightText);
	});
};

/**
 * Renders {{NAME}} tokens in a rendered Markdown DOM subtree.
 */
export const renderLiveVariablesInElement = (
	el: HTMLElement,
	plugin: LiveVariables
) => {
	captureCodeBlockSources(el, plugin);
	refreshRenderedLiveVariablesInElement(el, plugin);
	const doc = el.ownerDocument;
	const walker = doc.createTreeWalker(
		el,
		NodeFilter.SHOW_TEXT,
		null
	);
	const targets: Text[] = [];
	let current = walker.nextNode();
	while (current) {
		const text = current.nodeValue ?? "";
		if (text.includes("{{") && shouldProcessRenderedTextNode(current)) {
			targets.push(current as Text);
		}
		current = walker.nextNode();
	}

	for (const node of targets) {
		const text = node.nodeValue ?? "";
		liveVariableRegex.lastIndex = 0;
		let match: RegExpExecArray | null;
		let lastIndex = 0;
		let replaced = false;
		const fragment = doc.createDocumentFragment();

		while ((match = liveVariableRegex.exec(text)) !== null) {
			const content = match[1];
			if (!isKnownVariable(content, plugin.vaultProperties)) {
				continue;
			}
			const value = resolveLiveVariableValue(
				content,
				plugin.vaultProperties
			);
			if (value === undefined) {
				continue;
			}

			if (match.index > lastIndex) {
				fragment.appendChild(
					doc.createTextNode(
						text.slice(lastIndex, match.index)
					)
				);
			}
			const span = doc.createElement("span");
			if (plugin.settings.highlightText) {
				span.className = "lv-live-text";
			}
			span.textContent = value;
			configureVariableElement(span, content, match[0], plugin);
			fragment.appendChild(span);
			lastIndex = match.index + match[0].length;
			replaced = true;
		}

		if (!replaced) {
			continue;
		}
		if (lastIndex < text.length) {
			fragment.appendChild(
				doc.createTextNode(text.slice(lastIndex))
			);
		}
		node.replaceWith(fragment);
	}
};

export const liveVariableReadingProcessor =
	(plugin: LiveVariables) => (
		el: HTMLElement,
		ctx: MarkdownPostProcessorContext
	) => {
		const child = new MarkdownRenderChild(el);
		child.registerDomEvent(
			el,
			"click",
			(event) => handleCodeBlockCopy(event, plugin),
			{ capture: true }
		);
		ctx.addChild(child);
		renderLiveVariablesInElement(el, plugin);
	};
