// Minimal runtime surface needed to bundle VaultProperties for a Node benchmark.
// Type checking still uses Obsidian's real declarations.
export class TFile {
	path: string;
	extension: string;

	constructor(path: string) {
		this.path = path;
		this.extension = path.split(".").pop() ?? "";
	}
}

export class TFolder {
	path: string;

	constructor(path: string) {
		this.path = path;
	}
}
