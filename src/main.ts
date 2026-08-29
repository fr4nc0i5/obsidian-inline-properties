import { Plugin } from "obsidian";
import {
	DEFAULT_SETTINGS,
	LiveVariablesSettings,
	LiveVariablesSettingTab,
} from "./LiveVariablesSettings";
import VaultProperties from "./VaultProperties";
import metadataCacheChangeEvent from "./events/metadata-cache-change";
import { createMetadataStartupCoordinator } from "./events/metadata-startup";
import activeLeafChangeEvent from "./events/active-leaf-change";
import {
	vaultDeleteEvent,
	vaultRenameEvent,
} from "./events/vault-file-change";
import { VariableSuggest } from "./suggest/variable-suggest";
import {
	liveVariableExtension,
	refreshAllLiveVariables,
} from "./editor/live-variable-extension";
import { liveVariableReadingProcessor } from "./editor/reading-mode-processor";
import { handleRenderedLiveVariableCopy } from "./editor/rendered-clipboard";

export default class LiveVariables extends Plugin {
	public settings: LiveVariablesSettings;
	public vaultProperties: VaultProperties;
	private readonly clipboardDocuments = new WeakSet<Document>();

	async onload() {
		await this.loadSettings();

		this.vaultProperties = new VaultProperties(this.app);

		this.registerEvent(activeLeafChangeEvent(this));
		this.registerEvent(metadataCacheChangeEvent(this));
		this.registerEvent(vaultDeleteEvent(this));
		this.registerEvent(vaultRenameEvent(this));

		this.registerEditorSuggest(new VariableSuggest(this));
		this.registerEditorExtension([liveVariableExtension(this)]);
		this.registerMarkdownPostProcessor(liveVariableReadingProcessor(this));
		this.registerWorkspaceClipboardDocuments();
		this.registerEvent(
			this.app.workspace.on("window-open", (_workspaceWindow, window) => {
				this.registerClipboardDocument(window.document);
			})
		);

		const metadataStartup = createMetadataStartupCoordinator(() =>
			this.rebuildPropertiesFromMetadata()
		);
		this.register(metadataStartup.unload);
		this.registerEvent(
			this.app.metadataCache.on("resolved", () => {
				metadataStartup.metadataResolved();
			})
		);
		this.app.workspace.onLayoutReady(() => {
			metadataStartup.layoutReady();
			this.registerWorkspaceClipboardDocuments();
		});

		this.addSettingTab(new LiveVariablesSettingTab(this.app, this));
	}

	onunload() {}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<LiveVariablesSettings>
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	refreshLiveVariables() {
		this.vaultProperties.updateLocalProperties();
		refreshAllLiveVariables(this);
	}

	private rebuildPropertiesFromMetadata() {
		this.vaultProperties.rebuildIndex();
		refreshAllLiveVariables(this);
	}

	private registerClipboardDocument(document: Document) {
		if (this.clipboardDocuments.has(document)) return;
		this.clipboardDocuments.add(document);
		this.registerDomEvent(
			document,
			"copy",
			(event) => handleRenderedLiveVariableCopy(event, this),
			{ capture: true }
		);
	}

	private registerWorkspaceClipboardDocuments() {
		this.registerClipboardDocument(
			this.app.workspace.containerEl.ownerDocument
		);
		this.app.workspace.iterateAllLeaves((leaf) => {
			this.registerClipboardDocument(leaf.view.containerEl.ownerDocument);
		});
	}
}
