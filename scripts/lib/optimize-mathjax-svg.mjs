import path from 'node:path';
import { toHtml } from 'hast-util-to-html';
import rehypeParse from 'rehype-parse';
import { optimize } from 'svgo';
import { unified } from 'unified';
import { visit, SKIP } from 'unist-util-visit';
import { formatChange } from './format-change.mjs';

/** @import { Element, Root } from 'hast' */

/**
 * MathJax local font cache ids look like `MJX-3-NCM-I-1D452`: an equation
 * counter, then the glyph name. The glyph name is stable across formulas.
 */
const LOCAL_GLYPH_ID = /^MJX-\d+-(.+)$/;
const LOCAL_GLYPH_REFERENCE = /MJX-\d+-/;

/**
 * One decimal place. MathJax path data is almost all integers, and the few
 * fractional transforms and lengths survive at this precision.
 */
const FLOAT_PRECISION = 1;

const fragmentParser = unified().use(rehypeParse, { fragment: true });

/**
 * Glyph paths sit inside the formula svg, so one SVGO pass shortens them
 * along with the rest of the drawing. Running SVGO on each shared group and
 * then on the svg produced the same markup.
 */
const mathjaxSvgo = {
	multipass: true,
	floatPrecision: FLOAT_PRECISION,
	plugins: [
		{
			name: 'preset-default',
			params: {
				floatPrecision: FLOAT_PRECISION,
				overrides: {
					// Ids are referenced from later formulas on the same page.
					cleanupIds: false,
					// Scale and the first four matrix values use transformPrecision,
					// which otherwise stays at 5 when only floatPrecision is set.
					convertTransform: {
						floatPrecision: FLOAT_PRECISION,
						transformPrecision: FLOAT_PRECISION,
					},
					removeUnknownsAndDefaults: {
						keepRoleAttr: true,
						keepAriaAttrs: true,
						keepDataAttrs: false,
					},
				},
			},
		},
		{ name: 'cleanupListOfValues', params: { floatPrecision: FLOAT_PRECISION } },
		'removeXlink',
		'removeScripts',
		'removeRasterImages',
		'removeXMLNS',
		{
			name: 'addAttributesToSVGElement',
			params: { attributes: [{ focusable: 'false' }] },
		},
	],
};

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
 * @param {Element} node
 * @returns {boolean}
 */
function referencesMathJaxGlyph(node) {
	let found = false;
	visit(node, 'element', (element) => {
		if (found) return;
		for (const value of Object.values(element.properties ?? {})) {
			if (typeof value === 'string' && LOCAL_GLYPH_REFERENCE.test(value)) {
				found = true;
			}
		}
	});
	return found;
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
 * @param {Element} svg
 */
function shareMathGlyphGroups(svg) {
	visit(svg, 'element', (node, index, parent) => {
		rewriteLocalGlyphReferences(node);
		const id = stringProperty(node, 'id');
		if (!id || !parent || index === undefined) return;
		const stable = LOCAL_GLYPH_ID.exec(id)?.[1];
		if (!stable) return;
		const shared = `MJX-${stable}`;
		if (node.tagName === 'g') {
			node.properties.id = shared;
			return;
		}
		delete node.properties.id;
		parent.children[index] = {
			type: 'element',
			tagName: 'g',
			properties: { id: shared },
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
 * Remove a MathJax `<g>` the second time its id and content have already
 * appeared. The first group stays, so `href="#id"` keeps resolving. Surviving
 * glyph ids are shortened once per page; every `<use>` is pointed at that id.
 * @param {Element[]} svgs
 * @returns {number}
 */
function purgeDuplicateGroups(svgs) {
	/** @type {Map<string, string>} */
	const seen = new Map();
	/** @type {Map<string, string>} */
	const short = new Map();
	let next = 0;
	let removed = 0;

	for (const svg of svgs) {
		visit(svg, 'element', (node, index, parent) => {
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
	}

	for (const svg of svgs) {
		visit(svg, 'element', (node) => {
			if (!node.properties) return;
			for (const [key, value] of Object.entries(node.properties)) {
				if (typeof value !== 'string' || !value.includes('#MJX-')) continue;
				node.properties[key] = value.replace(/#MJX-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*/g, (token) => {
					const compact = short.get(token.slice(1));
					return compact ? `#${compact}` : token;
				});
			}
		});

		visit(svg, 'element', (node, index, parent) => {
			if (node.tagName !== 'defs' || !parent || index === undefined) return;
			if (hasElementChild(node)) return;
			parent.children.splice(index, 1);
			return [SKIP, index];
		});
	}

	return removed;
}

/**
 * SVGO rounds attributes, path data, and transforms. Numbers inside a CSS
 * `style` value are left as MathJax wrote them, so those are rounded here.
 * @param {string} markup
 * @returns {string}
 */
function roundStyleValues(markup) {
	return markup.replace(/style="([^"]*)"/g, (_match, style) => {
		const rounded = style.replace(/-?\d*\.\d+/g, (number) => {
			const value = Number(Number(number).toFixed(FLOAT_PRECISION));
			return Object.is(value, -0) ? '0' : String(value);
		});
		return `style="${rounded}"`;
	});
}

/**
 * @param {string} markup
 * @returns {Element | undefined}
 */
function svgFromMarkup(markup) {
	const root = /** @type {Root} */ (fragmentParser.parse(markup));
	/** @type {Element | undefined} */
	let svg;
	visit(root, 'element', (node) => {
		if (!svg && node.tagName === 'svg') svg = node;
	});
	return svg;
}

/**
 * Share identical MathJax glyph groups, then compress each formula svg.
 * Other svgs on the page are left alone. Call it to get a transformer;
 * the transformer may be async.
 * @returns {(tree: Root, file: { path: string, cwd: string, data: Record<string, unknown> }) => void}
 */
export function optimizeMathjaxSvg() {
	return function optimizeMathjaxSvgTransformer(tree, file) {
		/** @type {{ node: Element, index: number, parent: Element }[]} */
		const formulas = [];
		visit(tree, 'element', (node, index, parent) => {
			if (node.tagName !== 'svg' || !parent || index === undefined) return;
			if (!referencesMathJaxGlyph(node)) return;
			formulas.push({ node, index, parent });
		});
		if (formulas.length === 0) return;

		for (const formula of formulas) shareMathGlyphGroups(formula.node);
		const removed = purgeDuplicateGroups(formulas.map((formula) => formula.node));

		let before = 0;
		let after = 0;
		for (const formula of formulas) {
			const markup = toHtml(formula.node);
			const optimized = roundStyleValues(optimize(markup, mathjaxSvgo).data);
			before += Buffer.byteLength(markup);
			after += Buffer.byteLength(optimized);
			const replacement = svgFromMarkup(optimized);
			if (replacement) formula.parent.children[formula.index] = replacement;
		}

		const relative = path.relative(file.cwd, file.path);
		if (removed > 0) console.log(`${relative}  svg groups  removed ${removed}`);
		if (before !== after) {
			console.log(`${relative}  mathjax svg  ${formatChange(before, after)}`);
		}
		if (removed > 0 || before !== after) file.data.changed = true;
		file.data.svgGroupsRemoved = removed;
	};
}
