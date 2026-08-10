import LiveVariables from "src/main";
import { refreshAllLiveVariables } from "src/editor/live-variable-extension";

const metadataCacheChangeEvent = (plugin: LiveVariables) =>
	plugin.app.metadataCache.on("changed", (file, _, cache) => {
		const frontmatterProperties = cache.frontmatter;
		const propertyChanged = plugin.vaultProperties.propertyChanged(
			file,
			frontmatterProperties
		);
		if (propertyChanged) {
			plugin.vaultProperties.updateProperties(file);
			refreshAllLiveVariables(plugin);
		}
	});

export default metadataCacheChangeEvent;
