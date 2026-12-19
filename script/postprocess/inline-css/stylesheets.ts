import { visit } from 'unist-util-visit';
import type { Element, Nodes, Parents, Root } from 'hast';

export function isStylesheetLink(node: Nodes): node is Element {
	if (node.type !== 'element' || node.tagName !== 'link') {
		return false;
	}
	const href = node.properties?.href;
	if (typeof href !== 'string' || !href.endsWith('.css')) {
		return false;
	}
	const rel = node.properties?.rel as string | Array<string> | undefined;
	if (Array.isArray(rel)) {
		return rel.includes('stylesheet');
	}
	return rel === 'stylesheet';
}

export interface StylesheetLink {
	node: Element;
	parent: Parents;
	index: number;
	href: string;
}

export function stylesheetLinksIn(tree: Root): StylesheetLink[] {
	const links: StylesheetLink[] = [];
	visit(tree, 'element', (node, index, parent) => {
		if (!parent || index === undefined || !isStylesheetLink(node)) {
			return;
		}
		const href = node.properties.href as string;
		links.push({ node, parent, index, href });
	});
	return links;
}

function mediaOf(node: Element): string {
	const media = node.properties?.media;
	return typeof media === 'string' ? media : '';
}

function isIgnorableBetweenLinks(node: Nodes): boolean {
	if (node.type === 'comment') return true;
	return node.type === 'text' && node.value.trim() === '';
}

/**
 * Stylesheet `<link>` tags that share a parent are one hierarchy. A run stays
 * together across whitespace and comments. A different `media`, a `<style>`,
 * or any other element starts a new group so cascade order stays intact.
 * Links are kept in document order.
 */
export function stylesheetLinkGroupsIn(tree: Root): StylesheetLink[][] {
	const groups: StylesheetLink[][] = [];

	visit(tree, (node) => {
		if (!('children' in node) || !Array.isArray(node.children)) return;
		const parent = node as Parents;
		let current: StylesheetLink[] = [];
		const flush = () => {
			if (current.length > 0) groups.push(current);
			current = [];
		};

		for (let index = 0; index < parent.children.length; index += 1) {
			const child = parent.children[index] as Nodes;
			if (isStylesheetLink(child)) {
				const href = child.properties.href as string;
				if (current.length > 0 && mediaOf(current[0]!.node) !== mediaOf(child)) {
					flush();
				}
				current.push({ node: child, parent, index, href });
				continue;
			}
			if (current.length > 0 && isIgnorableBetweenLinks(child)) continue;
			flush();
		}
		flush();
	});

	return groups;
}

/**
 * Concatenate stylesheets in link order. A newline keeps a trailing comment
 * or unfinished token in one file from swallowing the next file.
 */
export function joinCss(parts: readonly string[]): string {
	return parts.filter((part) => part.length > 0).join('\n');
}

export function styleElementFromCss(css: string): Element {
	return {
		type: 'element',
		tagName: 'style',
		properties: {},
		children: css ? [{ type: 'text', value: css }] : [],
	};
}

/**
 * Replace a same-hierarchy run of stylesheet `<link>` tags with one `<style>`
 * that holds `css` as given. This only inserts the CSS.
 */
export function inlineStylesheetGroup(group: readonly StylesheetLink[], css: string): void {
	const first = group[0];
	if (!first) return;
	(first.parent.children as Element[])[first.index] = styleElementFromCss(css);
	for (let i = group.length - 1; i >= 1; i -= 1) {
		const extra = group[i]!;
		extra.parent.children.splice(extra.index, 1);
	}
}
