import { App, PluginSettingTab, Setting, SettingDefinitionItem } from "obsidian";
import LiveVariable from "./main";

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

	constructor(app: App, plugin: LiveVariable) {
		super(app, plugin);
		this.plugin = plugin;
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
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName("Live variables").setHeading();

		for (const def of this.getSettingDefinitions()) {
			if (!("control" in def)) continue;
			const control = def.control;
			if (control?.type !== "toggle") continue;
			const key = control.key as keyof LiveVariablesSettings;
			new Setting(containerEl)
				.setName(def.name)
				.setDesc(def.desc ?? "")
				.addToggle((toggle) =>
					toggle
						.setValue(this.plugin.settings[key])
						.onChange((value) => this.setControlValue(key, value))
				);
		}
	}
}
