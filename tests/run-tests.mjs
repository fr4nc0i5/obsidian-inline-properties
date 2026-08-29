import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { build } from "esbuild";

const temporaryDirectory = mkdtempSync(
	join(tmpdir(), "inline-properties-tests-")
);
const testBundle = join(temporaryDirectory, "tests.mjs");

try {
	await build({
		entryPoints: ["tests/test-suite.ts"],
		bundle: true,
		platform: "node",
		format: "esm",
		target: "node20",
		outfile: testBundle,
		logLevel: "silent",
		plugins: [
			{
				name: "obsidian-runtime-stub",
				setup(build) {
					build.onResolve({ filter: /^obsidian$/ }, () => ({
						path: resolve("benchmarks/obsidian-stub.ts"),
					}));
				},
			},
		],
	});

	const result = spawnSync(process.execPath, [testBundle], {
		stdio: "inherit",
	});
	if (result.error) {
		throw result.error;
	}
	process.exitCode = result.status ?? 1;
} finally {
	rmSync(temporaryDirectory, { recursive: true, force: true });
}
