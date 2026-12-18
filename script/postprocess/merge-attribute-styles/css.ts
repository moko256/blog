interface RawNode {
	type: 'raw';
	text: string;
}

interface RuleNode {
	type: 'rule';
	prelude: string;
	selectorKey: string;
	children: CssNode[];
}

interface AtNode {
	type: 'at';
	prelude: string;
	selectorKey: string;
	children: CssNode[];
}

type CssNode = RawNode | RuleNode | AtNode;

function endOfComment(css: string, index: number): number {
	const end = css.indexOf('*/', index + 2);
	return end === -1 ? css.length : end + 2;
}

function endOfString(css: string, index: number): number {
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
 */
function endOfBlock(css: string, openIndex: number): number {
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
 */
function indexAfterLastStatement(chunk: string): number {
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
 */
function stripCombinatorSpace(selector: string): string {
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

function selectorKeyOf(prelude: string): string {
	const withoutComments = prelude.replace(/\/\*[\s\S]*?\*\//g, ' ');
	const collapsed = withoutComments.trim().replace(/\s+/g, ' ');
	return stripCombinatorSpace(collapsed);
}

function parseBlock(css: string): CssNode[] | null {
	const nodes: CssNode[] = [];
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
			} as CssNode);
			i = braceEnd + 1;
			start = i;
			continue;
		}
		i += 1;
	}
	if (start < css.length) nodes.push({ type: 'raw', text: css.slice(start) });
	return nodes;
}

function serialize(nodes: CssNode[]): string {
	let out = '';
	for (const node of nodes) {
		if (node.type === 'raw') out += node.text;
		else out += `${node.prelude}{${serialize(node.children)}}`;
	}
	return out;
}

function joinDeclarations(left: string, right: string): string {
	const end = left.trimEnd();
	const start = right.trim();
	if (!end) return right;
	if (!start) return left;
	if (end.endsWith(';')) return `${end}${start}`;
	return `${end};${start}`;
}

function concatBlocks(left: CssNode[], right: CssNode[]): CssNode[] {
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

function commentText(prelude: string): string {
	const comments = prelude.match(/\/\*[\s\S]*?\*\//g);
	return comments ? comments.join('') : '';
}

/**
 * Rules with the same selector in one block are merged into the first rule.
 * An at-rule is its own hierarchy: its body is merged, and a later copy of
 * the at-rule stays where it is so rules between them keep their order.
 */
function mergeBlock(nodes: CssNode[]): { nodes: CssNode[]; didMerge: boolean } {
	const out: CssNode[] = [];
	const rules = new Map<string, RuleNode>();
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
			const created: RuleNode = { ...node, children: inner.nodes };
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

export function mergeCss(css: string): string {
	const nodes = parseBlock(css);
	if (!nodes) return css;
	const merged = mergeBlock(nodes);
	if (!merged.didMerge) return css;
	return serialize(merged.nodes);
}
