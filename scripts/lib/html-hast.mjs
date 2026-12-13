import { toHtml } from 'hast-util-to-html';
import rehypeParse from 'rehype-parse';
import { visit } from 'unist-util-visit';
import { unified } from 'unified';

/** @import { Element, Parents, Root } from 'hast' */

const parser = unified().use(rehypeParse, { fragment: false });

/**
 * @param {string} html
 * @returns {Root}
 */
export function parseHtmlDocument(html) {
	return /** @type {Root} */ (parser.parse(html));
}

/**
 * @param {Root} tree
 * @returns {string}
 */
export function stringifyHtmlDocument(tree) {
	return toHtml(tree, { allowDangerousCharacters: true });
}

/**
 * @param {import('hast').Nodes} node
 * @returns {node is Element}
 */
export function isStylesheetLink(node) {
	if (node.type !== 'element' || node.tagName !== 'link') {
		return false;
	}
	const href = node.properties?.href;
	if (typeof href !== 'string' || !href.endsWith('.css')) {
		return false;
	}
	const rel = node.properties?.rel;
	if (Array.isArray(rel)) {
		return rel.includes('stylesheet');
	}
	return rel === 'stylesheet';
}

/**
 * @param {Root} tree
 * @returns {Array<{ node: Element, parent: Parents, index: number, href: string }>}
 */
export function stylesheetLinksIn(tree) {
	/** @type {Array<{ node: Element, parent: Parents, index: number, href: string }>} */
	const links = [];
	visit(tree, 'element', (node, index, parent) => {
		if (!parent || index === undefined || !isStylesheetLink(node)) {
			return;
		}
		const href = /** @type {string} */ (node.properties.href);
		links.push({ node, parent, index, href });
	});
	return links;
}

/**
 * @param {Element} node
 * @param {string} css
 * @returns {Element}
 */
export function styleElementFromCss(css) {
	return {
		type: 'element',
		tagName: 'style',
		properties: {},
		children: css ? [{ type: 'text', value: css }] : [],
	};
}