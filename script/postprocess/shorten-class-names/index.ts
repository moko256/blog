import path from 'node:path';
import { EXIT, visit } from 'unist-util-visit';
import type { Element } from 'hast';
import type { HtmlPluginTransformer } from '../plugins.ts';
import { collectCssScopes, dropCssAttributeSelectors, idHashPattern, renameCssScopes } from './css.ts';
import { scopeName } from './names.ts';
import {
	elementContainsJavaScript,
	readIdReferences,
	readScopeNames,
	writeScopeNames,
	type ScopeNames,
	type UnusedScopeNames,
} from './scopes.ts';

export { scopeName };

function styleText(node: Element): string {
	let text = '';
	for (const child of node.children) {
		if (child.type === 'text') text += child.value;
	}
	return text;
}

function pageCss(tree: Parameters<HtmlPluginTransformer>[0]): string {
	let css = '';
	visit(tree, 'element', (node) => {
		if (node.tagName === 'style') css += styleText(node);
	});
	return css;
}

/**
 * Shorten the attributes that scope CSS, after the rest of HTML optimization.
 *
 * The first walk reads each element in type order — id, then class, then
 * `data-astro-cid-*` — and, if it finds a tag or element that contains
 * JavaScript, stops. Names are then left as they are. Otherwise each name
 * that page CSS uses gets a short name in appearance order, skipping reserved
 * words, and those names are written back onto the same element and into
 * `<style>`. A class that CSS does not select is removed. An id is removed
 * only when CSS does not select it and HTML does not reference it. A
 * `data-astro-cid-*` that CSS does not select is removed, and so is its
 * selector. One that CSS does select is kept and shortened, but written as a
 * boolean attribute (`a`) rather than an empty value (`a=""`).
 */
export function shortenClassNames(): HtmlPluginTransformer {
	return function shortenClassNamesTransformer(tree, file) {
		const found: ScopeNames = {
			order: [],
			kinds: new Map(),
		};
		let blocked = false;

		visit(tree, 'element', (node) => {
			if (elementContainsJavaScript(node)) {
				blocked = true;
				return EXIT;
			}
			readScopeNames(node, found);
		});

		const relative = path.relative(file.cwd, file.path);
		if (blocked) {
			console.log(`${relative}  names unchanged (javascript)`);
			return;
		}
		if (found.order.length === 0) return;

		const classNames: string[] = [];
		const idNames: string[] = [];
		const attrNames: string[] = [];
		const idSet = new Set<string>();
		for (const name of found.order) {
			const kinds = found.kinds.get(name);
			if (!kinds) continue;
			if (kinds.has('class')) classNames.push(name);
			if (kinds.has('id')) {
				idNames.push(name);
				idSet.add(name);
			}
			if (kinds.has('attr')) attrNames.push(name);
		}

		const used = collectCssScopes(pageCss(tree), classNames, idNames, attrNames);
		const referencedIds = new Set<string>();
		const originalHashPattern = idHashPattern(idNames);
		visit(tree, 'element', (node) => {
			readIdReferences(node, idSet, referencedIds, originalHashPattern);
		});

		const unused: UnusedScopeNames = {
			classes: new Set(classNames.filter((name) => !used.classes.has(name))),
			ids: new Set(idNames.filter((name) => !used.ids.has(name) && !referencedIds.has(name))),
			attrs: new Set(attrNames.filter((name) => !used.attrs.has(name))),
		};

		const keptOrder = found.order.filter((name) => {
			const kinds = found.kinds.get(name);
			if (!kinds) return false;
			if (kinds.has('class') && !unused.classes.has(name)) return true;
			if (kinds.has('id') && !unused.ids.has(name)) return true;
			if (kinds.has('attr') && !unused.attrs.has(name)) return true;
			return false;
		});

		const shortByOriginal = new Map<string, string>();
		for (let index = 0; index < keptOrder.length; index += 1) {
			shortByOriginal.set(keptOrder[index] as string, scopeName(index));
		}

		const keptClassNames = classNames.filter((name) => !unused.classes.has(name));
		const keptIdNames = idNames.filter((name) => !unused.ids.has(name));
		const keptAttrNames = attrNames.filter((name) => !unused.attrs.has(name));
		const unusedAttrNames = [...unused.attrs];
		const keptIdSet = new Set(keptIdNames);
		const hashPattern = idHashPattern(keptIdNames);
		const removed = unused.classes.size + unused.ids.size + unused.attrs.size;

		let mutated = false;
		visit(tree, 'element', (node) => {
			if (writeScopeNames(node, shortByOriginal, keptIdSet, hashPattern, unused)) mutated = true;
			if (node.tagName !== 'style') return;
			for (const child of node.children) {
				if (child.type !== 'text') continue;
				const withoutUnused = dropCssAttributeSelectors(child.value, unusedAttrNames);
				const next = renameCssScopes(withoutUnused, shortByOriginal, keptClassNames, keptIdNames, keptAttrNames);
				if (next !== child.value) {
					child.value = next;
					mutated = true;
				}
			}
		});

		if (!mutated) return;
		file.data.changed = true;
		if (removed > 0) console.log(`${relative}  names  ${keptOrder.length}  removed ${removed}`);
		else console.log(`${relative}  names  ${keptOrder.length}`);
	};
}
