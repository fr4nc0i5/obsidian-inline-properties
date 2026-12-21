import { App, PluginSettingTab, SettingDefinitionItem } from "obsidian";
import LiveVariable from "./main";
import { createRoot, Root } from "react-dom/client";
import LiveVariablesReactSettingTab from "./components/LiveVariableReactSettingTab";

export interface LiveVariablesSettings {
	highlightText: boolean;
	copyResolvedValues: boolean;
	updateVariablePathsOnRename: boolean;
}

export const DEFAULT_SETTINGS: LiveVariablesSettings = {
	highlightText: false,
	copyResolvedValues: true,
	updateVariablePathsOnRename: true,
};

export class LiveVariablesSettingTab extends PluginSettingTab {
	plugin: LiveVariable;
	root: Root | null;

	constructor(app: App, plugin: LiveVariable) {
		super(app, plugin);
		this.plugin = plugin;
		this.root = createRoot(this.containerEl);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: "Highlight live text",
				desc: "Add highlighting style to inserted live variables.",
				control: { type: "toggle", key: "highlightText" },
			},
			{
				name: "Copy resolved values",
				desc: "When copying from notes or code blocks, replace {{variables}} with their current value instead of the raw syntax.",
				control: { type: "toggle", key: "copyResolvedValues" },
			},
			{
				name: "Update variable paths on rename",
				desc: "When a note or folder is renamed or moved, rewrite {{Path/Note.md.property}} variables in other notes to the new path.",
				control: { type: "toggle", key: "updateVariablePathsOnRename" },
			},
		];
	}

	getControlValue(key: string): unknown {
		return this.plugin.settings[key as keyof LiveVariablesSettings];
	}

	setControlValue(key: string, value: unknown): void {
		(this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
		void this.plugin.saveSettings();
	}

	display(): void {
		this.renderReactSettingTab();
	}

	renderReactSettingTab() {
		this.root?.render(
			<LiveVariablesReactSettingTab plugin={this.plugin} />
		);
	}
}
