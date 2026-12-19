import path from 'node:path';
import { EXIT, visit } from 'unist-util-visit';
import type { Element } from 'hast';
import type { HtmlPluginTransformer } from '../plugins.ts';
import { elementContainsJavaScript } from '../shorten-class-names/scopes.ts';
import {
	collectAttributeVariables,
	collectStylesheetVariables,
	renameAttributeVariables,
	renameStylesheetVariables,
} from './css.ts';
import { variableName } from './names.ts';

export { variableName };

type CssChunk = { kind: 'stylesheet' | 'attribute'; node: Element; css: string };

function styleText(node: Element): string | null {
	let text = '';
	for (const child of node.children) {
		if (child.type !== 'text') return null;
		text += child.value;
	}
	return text;
}

function styleAttribute(node: Element): string | null {
	const style = node.properties?.style;
	return typeof style === 'string' && style.length > 0 ? style : null;
}

function chunksIn(tree: Parameters<HtmlPluginTransformer>[0]): CssChunk[] {
	const chunks: CssChunk[] = [];
	visit(tree, 'element', (node) => {
		if (node.tagName === 'style') {
			const css = styleText(node);
			if (css) chunks.push({ kind: 'stylesheet', node, css });
		}
		const attr = styleAttribute(node);
		if (attr) chunks.push({ kind: 'attribute', node, css: attr });
	});
	return chunks;
}

function collectChunk(
	chunk: CssChunk,
	order: string[],
	seen: Set<string>,
	envNames: Set<string>,
): void {
	if (chunk.kind === 'stylesheet') collectStylesheetVariables(chunk.css, order, seen, envNames);
	else collectAttributeVariables(chunk.css, order, seen, envNames);
}

/**
 * Shorten CSS custom properties after PurgeCSS and LightningCSS minify.
 *
 * The first walk stops when the document contains JavaScript, matching
 * `shortenClassNames`. Otherwise each `--name` and `var(--name)` gets a short
 * dashed ident in first-seen order. `env()` names stay unchanged.
 */
export function shortenCssVariables(): HtmlPluginTransformer {
	return function shortenCssVariablesTransformer(tree, file) {
		let blocked = false;
		visit(tree, 'element', (node) => {
			if (elementContainsJavaScript(node)) {
				blocked = true;
				return EXIT;
			}
		});

		const relative = path.relative(file.cwd, file.path);
		if (blocked) {
			console.log(`${relative}  variables unchanged (javascript)`);
			return;
		}

		const chunks = chunksIn(tree);
		const envNames = new Set<string>();
		for (const chunk of chunks) collectChunk(chunk, [], new Set(), envNames);

		const order: string[] = [];
		const seen = new Set<string>();
		for (const chunk of chunks) collectChunk(chunk, order, seen, envNames);
		if (order.length === 0) return;

		const shortByOriginal = new Map<string, string>();
		for (let index = 0; index < order.length; index += 1) {
			shortByOriginal.set(order[index] as string, variableName(index, envNames));
		}

		let mutated = false;
		for (const chunk of chunks) {
			if (chunk.kind === 'stylesheet') {
				const next = renameStylesheetVariables(chunk.css, shortByOriginal, envNames);
				if (next !== chunk.css) {
					chunk.node.children = [{ type: 'text', value: next }];
					mutated = true;
				}
				continue;
			}
			const next = renameAttributeVariables(chunk.css, shortByOriginal, envNames);
			if (next !== chunk.css) {
				chunk.node.properties.style = next;
				mutated = true;
			}
		}

		if (!mutated) return;
		file.data.changed = true;
		console.log(`${relative}  variables  ${order.length}`);
	};
}
