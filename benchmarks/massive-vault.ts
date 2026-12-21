import type { App, FrontMatterCache, TFile } from "obsidian";
import VaultProperties from "../src/VaultProperties";

export interface BenchmarkResult {
	notes: number;
	propertiesPerNote: number;
	indexedPaths: number;
	variableCandidates: number;
	initialIndexMs: number;
	activeNoteRefreshMs: number;
	metadataChangeRefreshMs: number;
	suggestionPreparationMs: number;
	tenThousandLookupsMs: number;
	tenThousandMembershipChecksMs: number;
	retainedHeapMb: number;
	peakHeapGrowthMb: number;
}

interface SyntheticVault {
	app: App;
	files: TFile[];
	frontmatter: Map<string, FrontMatterCache>;
}

// Obsidian supplies this compatibility helper at runtime.
if (!String.prototype.contains) {
	String.prototype.contains = function (this: string, target: string): boolean {
		return this.includes(target);
	};
}

const forceGc = (): void => (globalThis as { gc?: () => void }).gc?.();

const elapsed = (operation: () => void): number => {
	const start = performance.now();
	operation();
	return performance.now() - start;
};

const round = (value: number): number => Math.round(value * 10) / 10;
const bytesToMb = (bytes: number): number => bytes / 1024 / 1024;

const expect = (condition: boolean, message: string) => {
	if (!condition) {
		throw new Error(`benchmark correctness check failed: ${message}`);
	}
};

export const runMassiveVaultBenchmark = (
	notes: number,
	propertiesPerNote: number,
	folderCount: number
): BenchmarkResult => {
	if (
		!Number.isSafeInteger(notes) ||
		notes < 1 ||
		!Number.isSafeInteger(propertiesPerNote) ||
		propertiesPerNote < 1 ||
		!Number.isSafeInteger(folderCount) ||
		folderCount < 1
	) {
		throw new Error("notes, properties, and folders must be positive integers");
	}
	folderCount = Math.min(folderCount, notes);

	const makeFrontmatter = (index: number): FrontMatterCache => {
		const frontmatter: FrontMatterCache = {};
		for (let property = 0; property < propertiesPerNote; property++) {
			const key = `field${property}`;
			switch (property % 4) {
				case 0:
					frontmatter[key] = `value-${index}-${property}`;
					break;
				case 1:
					frontmatter[key] = index * (property + 1);
					break;
				case 2:
					frontmatter[key] = index % 2 === 0;
					break;
				default:
					frontmatter[key] = {
						label: `nested-${index}-${property}`,
						rank: index + property,
					};
			}
		}
		return frontmatter;
	};

	const makeSyntheticVault = (): SyntheticVault => {
		const frontmatter = new Map<string, FrontMatterCache>();
		const files = Array.from({ length: notes }, (_, index) => {
			const folder = String(index % folderCount).padStart(4, "0");
			const path = `Area-${folder}/Note-${String(index).padStart(7, "0")}.md`;
			frontmatter.set(path, makeFrontmatter(index));
			return { path } as TFile;
		});

		const app = {
			vault: {
				getMarkdownFiles: () => files,
				getAbstractFileByPath: (path: string) =>
					files.find((file) => file.path === path) ?? null,
			},
			metadataCache: {
				getFileCache: (file: TFile) => ({
					frontmatter: frontmatter.get(file.path),
				}),
			},
			workspace: {
				getActiveFile: () => files[0] ?? null,
			},
		} as unknown as App;

		return { app, files, frontmatter };
	};

	const synthetic = makeSyntheticVault();
	forceGc();
	const heapBefore = process.memoryUsage().heapUsed;

	let vaultProperties!: VaultProperties;
	const initialIndexMs = elapsed(() => {
		vaultProperties = new VaultProperties(synthetic.app);
	});
	const referenceFile: TFile = synthetic.files[synthetic.files.length - 1];
	const expectedField0: unknown = synthetic.frontmatter.get(referenceFile.path)?.field0;
	expect(
		vaultProperties.getProperty(`${referenceFile.path}/field0`) ===
			expectedField0,
		"slash-style cross-vault lookup"
	);
	expect(
		vaultProperties.getProperty(`${referenceFile.path}.field0`) ===
			expectedField0,
		"dot-style cross-vault lookup"
	);
	expect(
		vaultProperties.hasProperty(`${referenceFile.path}.field0`),
		"cross-vault membership lookup"
	);
	expect(
		!vaultProperties.hasProperty(`${referenceFile.path}.missing`),
		"missing variable lookup"
	);
	forceGc();
	const retainedHeap = process.memoryUsage().heapUsed - heapBefore;
	let peakHeapGrowth = retainedHeap;
	const sampleHeapGrowth = () => {
		peakHeapGrowth = Math.max(
			peakHeapGrowth,
			process.memoryUsage().heapUsed - heapBefore
		);
	};

	const activeNoteRefreshMs = elapsed(() => {
		vaultProperties.updateLocalProperties(synthetic.files[0]);
	});
	sampleHeapGrowth();

	const changedFile = synthetic.files[Math.floor(synthetic.files.length / 2)];
	const changedFrontmatter = {
		...synthetic.frontmatter.get(changedFile.path),
		field0: "changed-value",
	};
	synthetic.frontmatter.set(changedFile.path, changedFrontmatter);
	const metadataChangeRefreshMs = elapsed(() => {
		if (!vaultProperties.propertyChanged(changedFile, changedFrontmatter)) {
			throw new Error("synthetic metadata change was not detected");
		}
		vaultProperties.updateFile(changedFile);
	});
	expect(
		vaultProperties.getProperty(`${changedFile.path}/field0`) ===
			"changed-value",
		"incremental metadata update"
	);
	sampleHeapGrowth();

	let variableCandidates = 0;
	const suggestionPreparationMs = elapsed(() => {
		const candidates = vaultProperties.getVariableCandidateKeys();
		variableCandidates = candidates.length;
	});
	sampleHeapGrowth();

	const lookupPaths = Array.from({ length: 10_000 }, (_, index) => {
		const fileIndex = index % synthetic.files.length;
		return `${synthetic.files[fileIndex].path}.field${index % propertiesPerNote}`;
	});
	const tenThousandLookupsMs = elapsed(() => {
		for (const path of lookupPaths) {
			vaultProperties.getProperty(path);
		}
	});
	sampleHeapGrowth();
	const tenThousandMembershipChecksMs = elapsed(() => {
		for (const path of lookupPaths) {
			vaultProperties.hasProperty(path);
		}
	});
	sampleHeapGrowth();

	const indexedPaths = vaultProperties.getIndexedPathCount();
	vaultProperties.removeFile(referenceFile.path);
	expect(
		!vaultProperties.hasProperty(`${referenceFile.path}/field0`),
		"file deletion cleanup"
	);
	vaultProperties.updateFile(referenceFile);
	expect(
		vaultProperties.getIndexedPathCount() === indexedPaths,
		"file reindex after deletion"
	);

	return {
		notes,
		propertiesPerNote,
		indexedPaths,
		variableCandidates,
		initialIndexMs: round(initialIndexMs),
		activeNoteRefreshMs: round(activeNoteRefreshMs),
		metadataChangeRefreshMs: round(metadataChangeRefreshMs),
		suggestionPreparationMs: round(suggestionPreparationMs),
		tenThousandLookupsMs: round(tenThousandLookupsMs),
		tenThousandMembershipChecksMs: round(
			tenThousandMembershipChecksMs
		),
		retainedHeapMb: round(bytesToMb(retainedHeap)),
		peakHeapGrowthMb: round(bytesToMb(peakHeapGrowth)),
	};
};
