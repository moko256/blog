import path from 'node:path';
import { PurgeCSS } from 'purgecss';
import { visit } from 'unist-util-visit';
import { formatChange } from './format-change.mjs';
import { stringifyHtmlDocument } from './html-hast.mjs';

/** @import { Element, Root } from 'hast' */

/**
 * @typedef {{ type: 'raw', text: string }} RawNode
 * @typedef {{ type: 'rule', prelude: string, selectorKey: string, children: CssNode[] }} RuleNode
 * @typedef {{ type: 'at', prelude: string, selectorKey: string, children: CssNode[] }} AtNode
 * @typedef {RawNode | RuleNode | AtNode} CssNode
 */

/**
 * @param {string} css
 * @param {number} index
 * @returns {number}
 */
function endOfComment(css, index) {
	const end = css.indexOf('*/', index + 2);
	return end === -1 ? css.length : end + 2;
}

/**
 * @param {string} css
 * @param {number} index
 * @returns {number}
 */
function endOfString(css, index) {
	const quote = css[index];
	let i = index + 1;
	while (i < css.length) {
		if (css[i] === '\\') {
			i += 2;
			continue;
		}
		if (css[i] === quote) return i + 1;
		i += 1;
	}
	return css.length;
}

/**
 * Index of the `}` that closes the `{` at `openIndex`, or -1 when the block
 * is unfinished. Braces inside strings and comments do not count.
 * @param {string} css
 * @param {number} openIndex
 * @returns {number}
 */
function endOfBlock(css, openIndex) {
	let depth = 1;
	let i = openIndex + 1;
	while (i < css.length) {
		const ch = css[i];
		if (ch === '/' && css[i + 1] === '*') {
			i = endOfComment(css, i);
			continue;
		}
		if (ch === '"' || ch === "'") {
			i = endOfString(css, i);
			continue;
		}
		if (ch === '{') depth += 1;
		else if (ch === '}') {
			depth -= 1;
			if (depth === 0) return i;
		}
		i += 1;
	}
	return -1;
}

/**
 * Statements such as `@import` end at `;`. The selector for the following
 * block starts after the last one, so an import is not swallowed into it.
 * @param {string} chunk
 * @returns {number}
 */
function indexAfterLastStatement(chunk) {
	let last = 0;
	let paren = 0;
	for (let i = 0; i < chunk.length; i += 1) {
		const ch = chunk[i];
		if (ch === '/' && chunk[i + 1] === '*') {
			i = endOfComment(chunk, i) - 1;
			continue;
		}
		if (ch === '"' || ch === "'") {
			i = endOfString(chunk, i) - 1;
			continue;
		}
		if (ch === '(') paren += 1;
		else if (ch === ')') paren = Math.max(0, paren - 1);
		else if (paren === 0 && ch === ';') last = i + 1;
	}
	return last;
}

/**
 * Selectors that differ only by whitespace around combinators are one hierarchy.
 * Descendant spaces stay, so `.a .b` and `.a.b` do not match.
 * @param {string} selector
 * @returns {string}
 */
function stripCombinatorSpace(selector) {
	let out = '';
	for (let i = 0; i < selector.length; i += 1) {
		const ch = selector[i];
		if (ch === '"' || ch === "'") {
			const end = endOfString(selector, i);
			out += selector.slice(i, end);
			i = end - 1;
			continue;
		}
		if (ch === '>' || ch === '+' || ch === '~' || ch === ',') {
			out = out.replace(/\s+$/, '');
			out += ch;
			while (selector[i + 1] === ' ') i += 1;
			continue;
		}
		out += ch;
	}
	return out;
}

/**
 * @param {string} prelude
 * @returns {string}
 */
function selectorKeyOf(prelude) {
	const withoutComments = prelude.replace(/\/\*[\s\S]*?\*\//g, ' ');
	const collapsed = withoutComments.trim().replace(/\s+/g, ' ');
	return stripCombinatorSpace(collapsed);
}

/**
 * @param {string} css
 * @returns {CssNode[] | null}
 */
function parseBlock(css) {
	/** @type {CssNode[]} */
	const nodes = [];
	let i = 0;
	let start = 0;
	let paren = 0;
	while (i < css.length) {
		const ch = css[i];
		if (ch === '/' && css[i + 1] === '*') {
			i = endOfComment(css, i);
			continue;
		}
		if (ch === '"' || ch === "'") {
			i = endOfString(css, i);
			continue;
		}
		if (ch === '(') {
			paren += 1;
			i += 1;
			continue;
		}
		if (ch === ')') {
			paren = Math.max(0, paren - 1);
			i += 1;
			continue;
		}
		if (paren === 0 && ch === '{') {
			const braceEnd = endOfBlock(css, i);
			if (braceEnd < 0) return null;
			const chunk = css.slice(start, i);
			const split = indexAfterLastStatement(chunk);
			if (split > 0) nodes.push({ type: 'raw', text: chunk.slice(0, split) });
			const prelude = chunk.slice(split);
			const children = parseBlock(css.slice(i + 1, braceEnd));
			if (!children) return null;
			const selectorKey = selectorKeyOf(prelude);
			nodes.push({
				type: selectorKey.startsWith('@') ? 'at' : 'rule',
				prelude,
				selectorKey,
				children,
			});
			i = braceEnd + 1;
			start = i;
			continue;
		}
		i += 1;
	}
	if (start < css.length) nodes.push({ type: 'raw', text: css.slice(start) });
	return nodes;
}

/**
 * @param {CssNode[]} nodes
 * @returns {string}
 */
function serialize(nodes) {
	let out = '';
	for (const node of nodes) {
		if (node.type === 'raw') out += node.text;
		else out += `${node.prelude}{${serialize(node.children)}}`;
	}
	return out;
}

/**
 * @param {string} left
 * @param {string} right
 * @returns {string}
 */
function joinDeclarations(left, right) {
	const end = left.trimEnd();
	const start = right.trim();
	if (!end) return right;
	if (!start) return left;
	if (end.endsWith(';')) return `${end}${start}`;
	return `${end};${start}`;
}

/**
 * @param {CssNode[]} left
 * @param {CssNode[]} right
 * @returns {CssNode[]}
 */
function concatBlocks(left, right) {
	if (left.length === 0) return right.slice();
	if (right.length === 0) return left.slice();
	const out = left.slice();
	let rest = right.slice();
	const last = out[out.length - 1];
	const first = rest[0];
	if (last?.type === 'raw' && first?.type === 'raw') {
		out[out.length - 1] = { type: 'raw', text: joinDeclarations(last.text, first.text) };
		rest = rest.slice(1);
	} else if (last?.type === 'raw' && first && first.type !== 'raw') {
		const end = last.text.trimEnd();
		if (end && !end.endsWith(';')) out[out.length - 1] = { type: 'raw', text: `${end};` };
	} else if (last && last.type !== 'raw' && first?.type === 'raw') {
		const start = first.text.trimStart();
		if (start && !start.startsWith(';')) {
			rest = [{ type: 'raw', text: `;${start}` }, ...rest.slice(1)];
		}
	}
	out.push(...rest);
	return out;
}

/**
 * @param {string} prelude
 * @returns {string}
 */
function commentText(prelude) {
	const comments = prelude.match(/\/\*[\s\S]*?\*\//g);
	return comments ? comments.join('') : '';
}

/**
 * Rules with the same selector in one block are merged into the first rule.
 * An at-rule is its own hierarchy: its body is merged, and a later copy of
 * the at-rule stays where it is so rules between them keep their order.
 * @param {CssNode[]} nodes
 * @returns {{ nodes: CssNode[], didMerge: boolean }}
 */
function mergeBlock(nodes) {
	/** @type {CssNode[]} */
	const out = [];
	/** @type {Map<string, RuleNode>} */
	const rules = new Map();
	let didMerge = false;

	for (const node of nodes) {
		if (node.type === 'raw') {
			out.push(node);
			continue;
		}
		const inner = mergeBlock(node.children);
		if (inner.didMerge) didMerge = true;
		if (node.type === 'at' || node.selectorKey === '') {
			out.push({ ...node, children: inner.nodes });
			continue;
		}
		const previous = rules.get(node.selectorKey);
		if (!previous) {
			const created = { ...node, children: inner.nodes };
			rules.set(node.selectorKey, created);
			out.push(created);
			continue;
		}
		const combined = mergeBlock(concatBlocks(previous.children, inner.nodes));
		previous.children = combined.nodes;
		const comments = commentText(node.prelude);
		if (comments) out.push({ type: 'raw', text: comments });
		didMerge = true;
	}

	return { nodes: out, didMerge };
}

/**
 * @param {string} css
 * @returns {string}
 */
function mergeCss(css) {
	const nodes = parseBlock(css);
	if (!nodes) return css;
	const merged = mergeBlock(nodes);
	if (!merged.didMerge) return css;
	return serialize(merged.nodes);
}

/**
 * @param {Element} node
 * @returns {string | null}
 */
function styleText(node) {
	let text = '';
	for (const child of node.children) {
		if (child.type !== 'text') return null;
		text += child.value;
	}
	return text;
}

/**
 * PurgeCSS reads every word of its content. Style text would keep the
 * selectors it is supposed to judge, so the style bodies are left out.
 * @param {Root} tree
 * @returns {string}
 */
function htmlWithoutStyleText(tree) {
	/** @type {{ node: Element, children: Element['children'] }[]} */
	const saved = [];
	visit(tree, 'element', (node) => {
		if (node.tagName !== 'style') return;
		saved.push({ node, children: node.children });
		node.children = [];
	});
	const html = stringifyHtmlDocument(tree);
	for (const item of saved) item.node.children = item.children;
	return html;
}

/**
 * Merge style rules that share a selector in the same hierarchy, then pass
 * that CSS through PurgeCSS and write it back onto the same `<style>`.
 *
 * A hierarchy is one stylesheet block: the top of a `<style>`, or the body of
 * one at-rule. The same selector later in that block is folded into the first
 * rule, declarations kept in source order. A second `@media` is not pulled
 * forward, so rules between the two blocks stay between them.
 * @returns {(tree: Root, file: { path: string, cwd: string, data: Record<string, unknown> }) => Promise<void>}
 */
export function mergeAttributeStyles() {
	/**
	 * @param {Root} tree
	 * @param {{ path: string, cwd: string, data: Record<string, unknown> }} file
	 */
	return async function mergeAttributeStylesTransformer(tree, file) {
		/** @type {Element[]} */
		const styles = [];
		visit(tree, 'element', (node) => {
			if (node.tagName === 'style') styles.push(node);
		});

		/** @type {{ node: Element, text: string }[]} */
		const jobs = [];
		for (const node of styles) {
			const text = styleText(node);
			if (text === null || text.length === 0) continue;
			jobs.push({ node, text });
		}
		if (jobs.length === 0) return;

		const content = htmlWithoutStyleText(tree);
		let before = 0;
		let after = 0;
		let rejected = 0;
		let changed = false;

		for (const job of jobs) {
			const merged = mergeCss(job.text);
			const [result] = await new PurgeCSS().purge({
				content: [{ raw: content, extension: 'html' }],
				css: [{ raw: merged }],
				rejected: true,
			});
			const next = result.css ?? '';
			rejected += result.rejected?.length ?? 0;
			before += Buffer.byteLength(job.text);
			after += Buffer.byteLength(next);
			if (next !== job.text) {
				job.node.children = [{ type: 'text', value: next }];
				changed = true;
			}
		}

		if (!changed) return;
		file.data.changed = true;
		const relative = path.relative(file.cwd, file.path);
		console.log(
			`${relative}  attribute styles  ${formatChange(before, after)}  rejected ${rejected}`,
		);
	};
}
