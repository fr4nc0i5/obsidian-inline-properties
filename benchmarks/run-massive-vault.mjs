import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import console from "node:console";
import { fileURLToPath } from "node:url";
import esbuild from "esbuild";

const benchmarkDir = dirname(fileURLToPath(import.meta.url));
const temporaryDir = mkdtempSync(join(tmpdir(), "live-variables-benchmark-"));
const outputFile = join(temporaryDir, "massive-vault.cjs");

const readOption = (name, fallback) => {
	const option = process.argv.find((argument) => argument.startsWith(`${name}=`));
	return option ? option.slice(name.length + 1) : fallback;
};

const noteCounts = readOption("--notes", "10000,50000,100000")
	.split(",")
	.map(Number);
const propertyCount = Number(readOption("--properties", "8"));
const folderCount = Number(readOption("--folders", "100"));

if (noteCounts.some((count) => !Number.isSafeInteger(count) || count < 1)) {
	throw new Error("--notes must be a comma-separated list of positive integers");
}

try {
	await esbuild.build({
		entryPoints: [join(benchmarkDir, "massive-vault.ts")],
		bundle: true,
		platform: "node",
		format: "cjs",
		target: "node20",
		outfile: outputFile,
		logLevel: "silent",
		plugins: [
			{
				name: "obsidian-runtime-stub",
				setup(build) {
					build.onResolve({ filter: /^obsidian$/ }, () => ({
						path: join(benchmarkDir, "obsidian-stub.ts"),
					}));
				},
			},
		],
	});

	const benchmark = createRequire(import.meta.url)(outputFile);
	const results = noteCounts.map((noteCount) =>
		benchmark.runMassiveVaultBenchmark(
			noteCount,
			propertyCount,
			folderCount
		)
	);

	console.table(
		results.map((result) => ({
			Notes: result.notes.toLocaleString(),
			"Indexed paths": result.indexedPaths.toLocaleString(),
			"Initial index (ms)": result.initialIndexMs,
			"Active note (ms)": result.activeNoteRefreshMs,
			"Metadata refresh (ms)": result.metadataChangeRefreshMs,
			"Suggestions (ms)": result.suggestionPreparationMs,
			"10k lookups (ms)": result.tenThousandLookupsMs,
			"10k known checks (ms)": result.tenThousandMembershipChecksMs,
			"Retained heap (MB)": result.retainedHeapMb,
			"Peak heap growth (MB)": result.peakHeapGrowthMb,
		}))
	);
	console.log(
		`Synthetic vault: ${propertyCount} properties/note across ${folderCount} folders.`
	);
} finally {
	rmSync(temporaryDir, { recursive: true, force: true });
}
