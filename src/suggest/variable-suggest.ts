import {
	Editor,
	EditorPosition,
	EditorSuggest,
	EditorSuggestContext,
	EditorSuggestTriggerInfo,
	prepareFuzzySearch,
	renderResults,
	SearchResult,
	TFile,
} from "obsidian";
import LiveVariables from "../main";
import { trancateString } from "../utils";

export interface Property {
	// Full reference inserted into the document, e.g. "Notes/Budget.md.rate".
	key: string;
	// Leaf property name shown prominently and matched against first ("rate").
	name: string;
	// De-emphasized path reference shown to the side ("Notes/Budget.md").
	path: string;
	// Fuzzy match on the name, used to highlight matched characters.
	match?: SearchResult;
}

interface RankedProperty extends Property {
	nameResult: SearchResult | null;
	pathResult: SearchResult | null;
}

const MAX_SUGGESTIONS = 100;

const splitKey = (key: string): Property => {
	const separator = Math.max(key.lastIndexOf("."), key.lastIndexOf("/"));
	if (separator === -1) {
		return { key, name: key, path: "" };
	}
	return {
		key,
		name: key.slice(separator + 1),
		path: key.slice(0, separator),
	};
};

const compareRankedProperties = (
	a: RankedProperty,
	b: RankedProperty
): number => {
	const aRank: [number, number] = a.nameResult
		? [0, -a.nameResult.score]
		: [1, -(a.pathResult?.score ?? 0)];
	const bRank: [number, number] = b.nameResult
		? [0, -b.nameResult.score]
		: [1, -(b.pathResult?.score ?? 0)];
	return aRank[0] - bRank[0] || aRank[1] - bRank[1];
};

// Matches an open, not-yet-closed {{ token from the start of the line up to the
// cursor, capturing the partial variable name typed so far.
const TRIGGER_RE = /\{\{([^{}]*)$/;

export class VariableSuggest extends EditorSuggest<Property> {
	plugin: LiveVariables;

	constructor(plugin: LiveVariables) {
		super(plugin.app);
		this.plugin = plugin;
	}

	onTrigger(
		cursor: EditorPosition,
		editor: Editor,
		_file: TFile
	): EditorSuggestTriggerInfo | null {
		const lineUpToCursor = editor
			.getLine(cursor.line)
			.substring(0, cursor.ch);
		const match = TRIGGER_RE.exec(lineUpToCursor);
		if (!match) {
			return null;
		}
		return {
			start: { line: cursor.line, ch: cursor.ch - match[0].length },
			end: cursor,
			query: match[1],
		};
	}

	getSuggestions(context: EditorSuggestContext): Property[] {
		const candidateKeys =
			this.plugin.vaultProperties.getVariableCandidateKeys();

		const query = context.query.trim();
		if (query.length === 0) {
			return candidateKeys.slice(0, MAX_SUGGESTIONS).map(splitKey);
		}

		// Match the variable name first; fall back to the path so cross-vault
		// references stay reachable, but always rank name matches ahead of them.
		const fuzzy = prepareFuzzySearch(query);
		const results: RankedProperty[] = [];
		for (const key of candidateKeys) {
			const candidate = splitKey(key);
			const nameResult = fuzzy(candidate.name);
			const pathResult = nameResult ? null : fuzzy(candidate.path);
			if (nameResult === null && pathResult === null) {
				continue;
			}
			results.push({
				...candidate,
				match: nameResult ?? undefined,
				nameResult,
				pathResult,
			});
			if (results.length === MAX_SUGGESTIONS * 2) {
				results.sort(compareRankedProperties);
				results.length = MAX_SUGGESTIONS;
			}
		}

		return results
			.sort(compareRankedProperties)
			.slice(0, MAX_SUGGESTIONS)
			.map(({ key, name, path, match }) => ({ key, name, path, match }));
	}

	renderSuggestion(property: Property, el: HTMLElement): void {
		const title = el.createDiv({ cls: "lv-suggest-title" });
		const nameEl = title.createSpan({ cls: "lv-suggest-name" });
		if (property.match) {
			renderResults(nameEl, property.name, property.match);
		} else {
			nameEl.setText(property.name);
		}
		if (property.path) {
			title.createSpan({
				cls: "lv-suggest-path",
				text: property.path,
			});
		}
		el.createEl("small", {
			text: trancateString(
				this.plugin.vaultProperties.getPropertyPreview(property.key),
				100
			),
		});
	}

	selectSuggestion(property: Property): void {
		if (!this.context) {
			return;
		}
		const { editor, start, end } = this.context;
		// Obsidian's bracket auto-close may already have inserted the closing
		// braces; consume up to two trailing "}" after the cursor so we don't
		// end up with "{{name}}}}".
		const trailing = editor
			.getLine(end.line)
			.slice(end.ch)
			.match(/^\}{1,2}/);
		const replaceEnd: EditorPosition = trailing
			? { line: end.line, ch: end.ch + trailing[0].length }
			: end;
		const insert = `{{${property.key}}}`;
		editor.replaceRange(insert, start, replaceEnd);
		editor.setCursor({
			line: start.line,
			ch: start.ch + insert.length,
		});
		this.close();
	}
}
