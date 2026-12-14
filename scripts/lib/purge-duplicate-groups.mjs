import path from 'node:path';
import { toHtml } from 'hast-util-to-html';
import { visit, SKIP } from 'unist-util-visit';

/** @import { Element, Root } from 'hast' */

/**
 * MathJax local font cache ids look like `MJX-3-NCM-I-1D452`: an equation
 * counter, then the glyph name. The glyph name is stable across formulas.
 */
const LOCAL_GLYPH_ID = /^MJX-\d+-(.+)$/;

/**
 * @param {string} id
 * @returns {string | undefined}
 */
function stableGlyphId(id) {
	const match = LOCAL_GLYPH_ID.exec(id);
	return match ? `MJX-${match[1]}` : undefined;
}

/**
 * @param {Element} node
 * @param {string} key
 * @returns {string | undefined}
 */
function stringProperty(node, key) {
	const value = node.properties?.[key];
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Content is everything that makes the group paint the same thing: attributes
 * other than `id`, and the children. Two groups with the same id but a
 * different transform or a different path are not the same group.
 * @param {Element} node
 * @returns {string}
 */
function contentSignature(node) {
	const properties = Object.fromEntries(
		Object.entries(node.properties ?? {})
			.filter(([key, value]) => key !== 'id' && value !== undefined && value !== null)
			.sort(([left], [right]) => left.localeCompare(right)),
	);
	return toHtml({
		type: 'element',
		tagName: node.tagName,
		properties,
		children: node.children,
	});
}

/**
 * @param {Element} node
 */
function rewriteLocalGlyphReferences(node) {
	for (const [key, value] of Object.entries(node.properties ?? {})) {
		if (typeof value !== 'string' || !value.includes('#MJX-')) continue;
		node.properties[key] = value.replace(/#MJX-\d+-/g, '#MJX-');
	}
}

/**
 * Turn per-equation MathJax glyph paths into groups that share a glyph id.
 * `<path id="MJX-2-NCM-I-1D452">` becomes `<g id="MJX-NCM-I-1D452"><path>`.
 * @param {Root} tree
 */
function shareMathGlyphGroups(tree) {
	visit(tree, 'element', (node, index, parent) => {
		rewriteLocalGlyphReferences(node);
		const id = stringProperty(node, 'id');
		if (!id || !parent || index === undefined) return;
		const stable = stableGlyphId(id);
		if (!stable) return;
		if (node.tagName === 'g') {
			node.properties.id = stable;
			return;
		}
		delete node.properties.id;
		parent.children[index] = {
			type: 'element',
			tagName: 'g',
			properties: { id: stable },
			children: [node],
		};
	});
}

/**
 * @param {Element} node
 * @returns {boolean}
 */
function hasElementChild(node) {
	return node.children.some((child) => child.type === 'element');
}

/**
 * Remove a `<g>` the second time its id and content have already appeared.
 * The first group stays, so `href="#id"` keeps resolving. Surviving MathJax
 * glyph ids are shortened once per page; every `<use>` is pointed at that id.
 * @param {Root} tree
 * @returns {{ removed: number }}
 */
function purgeDuplicateSvgGroups(tree) {
	shareMathGlyphGroups(tree);

	/** @type {Map<string, string>} */
	const seen = new Map();
	/** @type {Map<string, string>} */
	const short = new Map();
	let next = 0;
	let removed = 0;

	visit(tree, 'element', (node, index, parent) => {
		if (node.tagName !== 'g' || !parent || index === undefined) return;
		const id = stringProperty(node, 'id');
		if (!id) return;
		const signature = contentSignature(node);
		const previous = seen.get(id);
		if (previous === undefined) {
			seen.set(id, signature);
			if (id.startsWith('MJX-') && !short.has(id)) {
				const compact = `mjx${next.toString(36)}`;
				next += 1;
				short.set(id, compact);
				node.properties.id = compact;
			}
			return;
		}
		if (previous !== signature) return;
		parent.children.splice(index, 1);
		removed += 1;
		return [SKIP, index];
	});

	visit(tree, 'element', (node) => {
		if (!node.properties) return;
		for (const [key, value] of Object.entries(node.properties)) {
			if (typeof value !== 'string' || !value.includes('#MJX-')) continue;
			node.properties[key] = value.replace(/#MJX-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g, (token) => {
				const compact = short.get(token.slice(1));
				return compact ? `#${compact}` : token;
			});
		}
	});

	visit(tree, 'element', (node, index, parent) => {
		if (node.tagName !== 'defs' || !parent || index === undefined) return;
		if (hasElementChild(node)) return;
		parent.children.splice(index, 1);
		return [SKIP, index];
	});

	return { removed };
}

/**
 * Share identical SVG groups on one page. Same registration shape as an Astro
 * rehype plugin: call it to get a transformer. The transformer may be async.
 * @returns {(tree: Root, file: { path: string, cwd: string, data: Record<string, unknown> }) => void}
 */
export function shareSvgGroups() {
	return function shareSvgGroupsTransformer(tree, file) {
		const { removed } = purgeDuplicateSvgGroups(tree);
		file.data.svgGroupsRemoved = removed;
		if (removed > 0) {
			file.data.changed = true;
			console.log(`${path.relative(file.cwd, file.path)}  svg groups  removed ${removed}`);
		}
	};
}
