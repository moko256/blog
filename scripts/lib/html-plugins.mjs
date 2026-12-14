/**
 * Postprocess plugins use the same registration shape as Astro `rehypePlugins`:
 * a plugin function, or `[plugin, options]`. Calling the plugin (with options,
 * when the entry is a tuple) returns a transformer `(tree, file) => void`.
 * Transformers may be async. A transformer may also set `finalize`, which runs
 * once after every page.
 *
 * @typedef {import('hast').Root} Root
 * @typedef {{ path: string, cwd: string, data: Record<string, unknown> }} HtmlFile
 * @typedef {(tree: Root, file: HtmlFile) => void | Promise<void>} HtmlTransformer
 * @typedef {HtmlTransformer & { finalize?: () => void | Promise<void> }} HtmlPluginTransformer
 * @typedef {((options?: unknown) => HtmlPluginTransformer | void) | [plugin: (options?: unknown) => HtmlPluginTransformer | void, options?: unknown]} HtmlPluginEntry
 */

/**
 * @param {HtmlPluginEntry[]} entries
 * @returns {HtmlPluginTransformer[]}
 */
export function instantiatePlugins(entries) {
	/** @type {HtmlPluginTransformer[]} */
	const transformers = [];
	for (const entry of entries) {
		const transformer = Array.isArray(entry) ? entry[0](entry[1]) : entry();
		if (typeof transformer === 'function') transformers.push(transformer);
	}
	return transformers;
}

/**
 * @param {Root} tree
 * @param {HtmlFile} file
 * @param {HtmlPluginTransformer[]} transformers
 */
export async function applyPlugins(tree, file, transformers) {
	for (const transform of transformers) {
		await transform(tree, file);
	}
}

/**
 * @param {HtmlPluginTransformer[]} transformers
 */
export async function finalizePlugins(transformers) {
	for (const transform of transformers) {
		if (typeof transform.finalize === 'function') await transform.finalize();
	}
}
