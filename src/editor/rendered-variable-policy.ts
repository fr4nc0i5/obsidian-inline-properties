const IGNORED_RENDERED_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA"]);

/**
 * Returns whether a rendered Markdown text node may contain a live variable.
 * Fenced and inline code are intentionally supported: command snippets are a
 * primary use case for live variables.
 */
export const shouldProcessRenderedTextNode = (node: Node): boolean => {
	let element = node.parentElement;
	while (element) {
		if (IGNORED_RENDERED_TAGS.has(element.tagName)) {
			return false;
		}
		element = element.parentElement;
	}
	return true;
};
