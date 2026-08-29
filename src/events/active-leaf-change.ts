import LiveVariables from "src/main";

const activeLeafChangeEvent = (plugin: LiveVariables) =>
	plugin.app.workspace.on("active-leaf-change", (_leaf) => {
		plugin.vaultProperties.updateLocalProperties();
	});

export default activeLeafChangeEvent;
