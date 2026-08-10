import LiveVariables from "../main";
import {
	isKnownVariable,
	liveVariableRegex,
	resolveLiveVariableValue,
} from "./live-variable-shared";
import { openVariableEditor } from "./edit-variable-modal";

const isInsideCode = (node: Node): boolean => {
	let el = node.parentElement;
	while (el) {
		const tag = el.tagName;
		if (tag === "CODE" || tag === "PRE") {
			return true;
		}
		el = el.parentElement;
	}
	return false;
};

const configureVariableElement = (
	span: HTMLElement,
	content: string,
	plugin: LiveVariables
) => {
	span.classList.add("lv-live-variable");
	span.dataset.lvVariable = content.trim();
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
			span.replaceWith(el.ownerDocument.createTextNode(`{{${content}}}`));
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
		if (text.includes("{{") && !isInsideCode(current)) {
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
			configureVariableElement(span, content, plugin);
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
	(plugin: LiveVariables) => (el: HTMLElement) => {
		renderLiveVariablesInElement(el, plugin);
	};
