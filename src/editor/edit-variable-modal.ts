import { Modal, Notice, Setting } from "obsidian";
import type { ResolvedVariable, Properties } from "../VaultProperties";
import type LiveVariables from "../main";

type EditableValue = Exclude<Properties, undefined>;

export class EditVariableModal extends Modal {
	private inputValue = "";
	private booleanValue = false;
	private errorEl: HTMLElement | null = null;
	private saving = false;

	constructor(
		private readonly plugin: LiveVariables,
		private readonly variable: ResolvedVariable,
		private readonly onEditReference?: () => void
	) {
		super(plugin.app);
	}

	onOpen() {
		this.setTitle("Edit variable");
		this.modalEl.classList.add("lv-variable-edit-modal");
		this.contentEl.replaceChildren();

		new Setting(this.contentEl)
			.setName("Property")
			.setDesc(this.variable.propertyPath.join("."));
		new Setting(this.contentEl)
			.setName("Source")
			.setDesc(this.variable.file.path);

		const valueSetting = new Setting(this.contentEl)
			.setName("Value")
			.setClass("lv-variable-edit-value");
		const currentValue = this.variable.value;
		let focusEl: HTMLInputElement | HTMLTextAreaElement | null = null;

		if (typeof currentValue === "boolean") {
			this.booleanValue = currentValue;
			valueSetting.addToggle((toggle) => {
				toggle.setValue(currentValue).onChange((value) => {
					this.booleanValue = value;
				});
			});
		} else if (currentValue !== null && typeof currentValue === "object") {
			this.inputValue = JSON.stringify(currentValue, null, 2);
			valueSetting.addTextArea((text) => {
				text.setValue(this.inputValue).onChange((value) => {
					this.inputValue = value;
					this.setError("");
				});
				text.inputEl.rows = 8;
				text.inputEl.addEventListener("keydown", (event) => {
					if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
						event.preventDefault();
						void this.save();
					}
				});
				focusEl = text.inputEl;
			});
		} else {
			this.inputValue = currentValue === null ? "null" : String(currentValue);
			valueSetting.addText((text) => {
				text.setValue(this.inputValue).onChange((value) => {
					this.inputValue = value;
					this.setError("");
				});
				if (typeof currentValue === "number") {
					text.inputEl.type = "number";
					text.inputEl.step = "any";
				}
				text.inputEl.addEventListener("keydown", (event) => {
					if (event.key === "Enter") {
						event.preventDefault();
						void this.save();
					}
				});
				focusEl = text.inputEl;
			});
		}

		this.errorEl = this.contentEl.ownerDocument.createElement("div");
		this.errorEl.className = "lv-variable-edit-error";
		this.errorEl.setAttribute("role", "alert");
		this.contentEl.appendChild(this.errorEl);

		const actions = new Setting(this.contentEl).setClass(
			"lv-variable-edit-actions"
		);
		actions.addButton((button) => {
			button.setButtonText("Open source").onClick(async () => {
				this.close();
				await this.app.workspace
					.getLeaf(false)
					.openFile(this.variable.file);
			});
		});
		if (this.onEditReference) {
			actions.addButton((button) => {
				button.setButtonText("Edit reference").onClick(() => {
					this.close();
					this.onEditReference?.();
				});
			});
		}
		actions.addButton((button) => {
			button.setButtonText("Cancel").onClick(() => this.close());
		});
		actions.addButton((button) => {
			button.setButtonText("Save").setCta().onClick(() => this.save());
		});

		this.contentEl.ownerDocument.defaultView?.setTimeout(() => {
			focusEl?.focus();
			focusEl?.select();
		}, 0);
	}

	private parseValue(): EditableValue {
		const currentValue = this.variable.value;
		if (typeof currentValue === "boolean") {
			return this.booleanValue;
		}
		if (typeof currentValue === "number") {
			const value = Number(this.inputValue);
			if (this.inputValue.trim() === "" || !Number.isFinite(value)) {
				throw new Error("Enter a valid number.");
			}
			return value;
		}
		if (typeof currentValue === "string") {
			return this.inputValue;
		}
		if (currentValue === null) {
			if (this.inputValue.trim() !== "null") {
				throw new Error("This value must remain null.");
			}
			return null;
		}

		let value: unknown;
		try {
			value = JSON.parse(this.inputValue) as unknown;
		} catch {
			throw new Error("Enter valid JSON.");
		}
		if (Array.isArray(currentValue) && !Array.isArray(value)) {
			throw new Error("The value must remain a list.");
		}
		if (
			!Array.isArray(currentValue) &&
			(value === null || typeof value !== "object" || Array.isArray(value))
		) {
			throw new Error("The value must remain an object.");
		}
		return value as EditableValue;
	}

	private async save() {
		if (this.saving) return;
		this.setError("");

		let value: EditableValue;
		try {
			value = this.parseValue();
		} catch (error) {
			this.setError(this.getErrorMessage(error));
			return;
		}

		this.saving = true;
		try {
			await this.plugin.vaultProperties.updateVariable(this.variable, value);
			this.plugin.refreshLiveVariables();
			new Notice(`Updated ${this.variable.propertyPath.join(".")}`);
			this.close();
		} catch (error) {
			this.setError(this.getErrorMessage(error));
		} finally {
			this.saving = false;
		}
	}

	private setError(message: string) {
		if (this.errorEl) {
			this.errorEl.textContent = message;
		}
	}

	private getErrorMessage(error: unknown): string {
		return error instanceof Error ? error.message : "Unable to update the variable.";
	}
}

export const openVariableEditor = (
	plugin: LiveVariables,
	reference: string,
	onEditReference?: () => void
) => {
	const variable = plugin.vaultProperties.resolveVariable(reference);
	if (!variable) {
		new Notice("The variable source could not be found.");
		return;
	}
	new EditVariableModal(plugin, variable, onEditReference).open();
};
