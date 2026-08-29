import assert from "node:assert/strict";
import test from "node:test";
import { createMetadataStartupCoordinator } from "../src/events/metadata-startup";

test("rebuilds once when metadata resolves before layout", () => {
	let rebuilds = 0;
	const startup = createMetadataStartupCoordinator(() => rebuilds++);

	startup.metadataResolved();
	startup.metadataResolved();
	startup.layoutReady();

	assert.equal(rebuilds, 1);
});

test("rebuilds at layout and again when metadata later resolves", () => {
	let rebuilds = 0;
	const startup = createMetadataStartupCoordinator(() => rebuilds++);

	startup.layoutReady();
	startup.layoutReady();
	assert.equal(rebuilds, 1);

	startup.metadataResolved();
	assert.equal(rebuilds, 2);
});

test("does not rebuild after plugin unload", () => {
	let rebuilds = 0;
	const startup = createMetadataStartupCoordinator(() => rebuilds++);

	startup.unload();
	startup.layoutReady();
	startup.metadataResolved();

	assert.equal(rebuilds, 0);
});
