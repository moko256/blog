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

export function styleElementFromCss(css: string): Element {
	return {
		type: 'element',
		tagName: 'style',
		properties: {},
		children: css ? [{ type: 'text', value: css }] : [],
	};
}
