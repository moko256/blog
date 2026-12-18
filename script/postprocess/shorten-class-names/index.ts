import path from 'node:path';
import { EXIT, visit } from 'unist-util-visit';
import type { HtmlPluginTransformer } from '../plugins.ts';
import { idHashPattern, renameCssScopes } from './css.ts';
import { scopeName } from './names.ts';
import { elementContainsJavaScript, readScopeNames, writeScopeNames, type ScopeNames } from './scopes.ts';

export { scopeName };

/**
 * Shorten the attributes that scope CSS, after the rest of HTML optimization.
 *
 * The first walk reads each element in type order — id, then class, then
 * `data-astro-cid-*` — and, if it finds a tag or element that contains
 * JavaScript, stops. Names are then left as they are. Otherwise each distinct
 * name gets a short name in that appearance order, skipping reserved words,
 * and those names are written back onto the same element and into `<style>`.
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

		const shortByOriginal = new Map<string, string>();
		for (let index = 0; index < found.order.length; index += 1) {
			shortByOriginal.set(found.order[index] as string, scopeName(index));
		}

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
		const hashPattern = idHashPattern(idNames);

		let mutated = false;
		visit(tree, 'element', (node) => {
			if (writeScopeNames(node, shortByOriginal, idSet, hashPattern)) mutated = true;
			if (node.tagName !== 'style') return;
			for (const child of node.children) {
				if (child.type !== 'text') continue;
				const next = renameCssScopes(child.value, shortByOriginal, classNames, idNames, attrNames);
				if (next !== child.value) {
					child.value = next;
					mutated = true;
				}
			}
		});

		if (!mutated) return;
		file.data.changed = true;
		console.log(`${relative}  names  ${found.order.length}`);
	};
}
