interface MetadataStartupCoordinator {
	metadataResolved: () => void;
	layoutReady: () => void;
	unload: () => void;
}

/**
 * Coordinates the two Obsidian startup signals that can reveal a populated
 * metadata cache. The layout callback covers plugins loaded after `resolved`.
 */
export const createMetadataStartupCoordinator = (
	rebuildFromMetadata: () => void
): MetadataStartupCoordinator => {
	let loaded = true;
	let metadataResolved = false;
	let layoutHandled = false;

	return {
		metadataResolved: () => {
			if (!loaded || metadataResolved) {
				return;
			}
			metadataResolved = true;
			rebuildFromMetadata();
		},
		layoutReady: () => {
			if (!loaded || metadataResolved || layoutHandled) {
				return;
			}
			layoutHandled = true;
			rebuildFromMetadata();
		},
		unload: () => {
			loaded = false;
		},
	};
};
