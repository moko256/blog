import path from 'node:path';
import { visit } from 'unist-util-visit';
import type { Element, Parent } from 'hast';
import type { HtmlPluginTransformer } from '../plugins.ts';

function hasAttributes(node: Element): boolean {
	return Object.keys(node.properties ?? {}).length > 0;
}

/**
 * Replace attribute-less `span` elements with their children. Nested empty
 * spans are unwrapped first, so a line wrapper around colored tokens becomes
 * those tokens. Text nodes stay in place.
 */
function unwrapEmptySpans(parent: Parent, counts: { unwrapped: number }): void {
	const next: Parent['children'] = [];
	let changed = false;
	for (const child of parent.children) {
		if (child.type === 'element') unwrapEmptySpans(child, counts);
		if (child.type === 'element' && child.tagName === 'span' && !hasAttributes(child)) {
			next.push(...child.children);
			counts.unwrapped += 1;
			changed = true;
			continue;
		}
		next.push(child);
	}
	if (changed) parent.children = next;
}

/**
 * After unused classes are removed, Shiki line wrappers and other bare
 * `span` tags inside `code` no longer carry attributes. Unwrap those spans
 * so the highlighted tokens sit directly in the `code` element. Spans that
 * still have attributes, and spans outside `code`, stay.
 */
export function optimizeShikiSpans(): HtmlPluginTransformer {
	return function optimizeShikiSpansTransformer(tree, file) {
		const counts = { unwrapped: 0 };
		visit(tree, 'element', (node) => {
			if (node.tagName !== 'code') return;
			unwrapEmptySpans(node, counts);
		});
		if (counts.unwrapped === 0) return;

		file.data.changed = true;
		const relative = path.relative(file.cwd, file.path);
		console.log(`${relative}  shiki spans  unwrapped ${counts.unwrapped}`);
	};
}
