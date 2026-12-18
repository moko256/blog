import type { Root } from 'hast';

export interface HtmlFile {
	path: string;
	cwd: string;
	data: {
		changed?: boolean;
		svgGroupsRemoved?: number;
		[key: string]: unknown;
	};
}

export type HtmlTransformer = (tree: Root, file: HtmlFile) => void | Promise<void>;

export type HtmlPluginTransformer = HtmlTransformer & {
	finalize?: () => void | Promise<void>;
};

/**
 * Postprocess plugins use the same registration shape as Astro `rehypePlugins`:
 * a plugin function, or `[plugin, options]`. Calling the plugin (with options,
 * when the entry is a tuple) returns a transformer `(tree, file) => void`.
 * Transformers may be async. A transformer may also set `finalize`, which runs
 * once after every page.
 *
 * Options are not checked here. Each plugin reads its own.
 */
type PluginWithOptions = (options: any) => HtmlPluginTransformer | void;

export type HtmlPluginEntry = (() => HtmlPluginTransformer | void) | readonly [PluginWithOptions, any];

function isPluginWithOptions(entry: HtmlPluginEntry): entry is readonly [PluginWithOptions, any] {
	return Array.isArray(entry);
}

export function instantiatePlugins(entries: readonly HtmlPluginEntry[]): HtmlPluginTransformer[] {
	const transformers: HtmlPluginTransformer[] = [];
	for (const entry of entries) {
		const transformer = isPluginWithOptions(entry) ? entry[0](entry[1]) : entry();
		if (typeof transformer === 'function') transformers.push(transformer);
	}
	return transformers;
}

export async function applyPlugins(
	tree: Root,
	file: HtmlFile,
	transformers: readonly HtmlPluginTransformer[],
): Promise<void> {
	for (const transform of transformers) {
		await transform(tree, file);
	}
}

export async function finalizePlugins(transformers: readonly HtmlPluginTransformer[]): Promise<void> {
	for (const transform of transformers) {
		if (typeof transform.finalize === 'function') await transform.finalize();
	}
}
