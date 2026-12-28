function escapeRegExp(value: string): string {
	return value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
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
 * @param index Index of `u` in `url(`.
 */
function endOfUrl(css: string, index: number): number {
	let i = css.indexOf('(', index) + 1;
	let depth = 1;
	while (i < css.length && depth > 0) {
		const ch = css[i];
		if (ch === '"' || ch === "'") {
			i = endOfString(css, i);
			continue;
		}
		if (ch === '(') depth += 1;
		else if (ch === ')') depth -= 1;
		i += 1;
	}
	return i;
}

function alternation(names: string[]): string {
	if (names.length === 0) return '(?!)';
	return [...names].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
}

export function idHashPattern(idNames: string[]): RegExp | null {
	if (idNames.length === 0) return null;
	return new RegExp(`#(${alternation(idNames)})(?![A-Za-z0-9_-])`, 'g');
}

function scopePattern(classNames: string[], idNames: string[], attrNames: string[], includeIds: boolean): RegExp {
	const parts = [`\\.(?<class>${alternation(classNames)})(?![A-Za-z0-9_-])`];
	if (includeIds && idNames.length > 0) {
		parts.push(`#(?<id>${alternation(idNames)})(?![A-Za-z0-9_-])`);
	}
	if (attrNames.length > 0) {
		parts.push(`\\[(?<attr>${alternation(attrNames)})(?![A-Za-z0-9_-])`);
	}
	return new RegExp(parts.join('|'), 'g');
}

/**
 * Grouping at-rules keep selector context inside the block. Other blocks are
 * declarations, where `#abc` is a color rather than an id.
 */
function isGroupingAtRule(prelude: string): boolean {
	const text = prelude.replace(/\/\*[\s\S]*?\*\//g, ' ').trim().toLowerCase();
	return /^@(?:-webkit-|-moz-)?(?:media|supports|container|layer|scope|document|starting-style|keyframes)\b/.test(
		text,
	);
}

type CssSliceKind = 'selector' | 'decl' | 'url';

/**
 * Walk CSS the same way rename does: comments, strings, and `url()` stay
 * separate from selector and declaration slices. Id hashes in `url()` are
 * references; `#abc` inside a declaration is a color.
 */
function walkCss(css: string, onSlice: (kind: CssSliceKind, slice: string) => string): string {
	let out = '';
	let codeStart = 0;
	let boundary = 0;
	let i = 0;
	const stack: Array<'selector' | 'decl'> = [];
	const inSelector = () => stack.length === 0 || stack.at(-1) === 'selector';
	const flush = (end: number) => {
		if (end > codeStart) {
			const slice = css.slice(codeStart, end);
			out += onSlice(inSelector() ? 'selector' : 'decl', slice);
		}
		codeStart = end;
	};

	while (i < css.length) {
		const ch = css[i];
		if (ch === '/' && css[i + 1] === '*') {
			flush(i);
			const end = css.indexOf('*/', i + 2);
			i = end === -1 ? css.length : end + 2;
			out += css.slice(codeStart, i);
			codeStart = i;
			continue;
		}
		if (ch === '"' || ch === "'") {
			flush(i);
			i = endOfString(css, i);
			out += css.slice(codeStart, i);
			codeStart = i;
			continue;
		}
		if ((ch === 'u' || ch === 'U') && /^url\s*\(/i.test(css.slice(i, i + 8))) {
			const previous = i === 0 ? '' : css[i - 1];
			if (previous === '' || /[^A-Za-z0-9_-]/.test(previous)) {
				flush(i);
				i = endOfUrl(css, i);
				out += onSlice('url', css.slice(codeStart, i));
				codeStart = i;
				continue;
			}
		}
		if (ch === '{') {
			flush(i);
			stack.push(isGroupingAtRule(css.slice(boundary, i)) ? 'selector' : 'decl');
			out += '{';
			i += 1;
			codeStart = i;
			boundary = i;
			continue;
		}
		if (ch === '}') {
			flush(i);
			stack.pop();
			out += '}';
			i += 1;
			codeStart = i;
			boundary = i;
			continue;
		}
		i += 1;
	}
	flush(css.length);
	return out;
}

function scanScopeMatches(
	pattern: RegExp,
	code: string,
	found: { classes: Set<string>; ids: Set<string>; attrs: Set<string> },
): void {
	pattern.lastIndex = 0;
	for (const match of code.matchAll(pattern)) {
		const groups = match.groups;
		if (groups?.class) found.classes.add(groups.class);
		if (groups?.id) found.ids.add(groups.id);
		if (groups?.attr) found.attrs.add(groups.attr);
	}
}

/**
 * Names that page CSS actually selects. Strings, comments, and declaration
 * colors do not count. `#id` inside `url()` does count as an id use.
 */
export function collectCssScopes(
	css: string,
	classNames: string[],
	idNames: string[],
	attrNames: string[],
): { classes: Set<string>; ids: Set<string>; attrs: Set<string> } {
	const found = {
		classes: new Set<string>(),
		ids: new Set<string>(),
		attrs: new Set<string>(),
	};
	const selectorPattern = scopePattern(classNames, idNames, attrNames, true);
	const declarationPattern = scopePattern(classNames, idNames, attrNames, false);
	const hashPattern = idHashPattern(idNames);

	walkCss(css, (kind, slice) => {
		if (kind === 'url') {
			if (hashPattern) {
				hashPattern.lastIndex = 0;
				for (const match of slice.matchAll(hashPattern)) found.ids.add(match[1] as string);
			}
			return slice;
		}
		scanScopeMatches(kind === 'selector' ? selectorPattern : declarationPattern, slice, found);
		return slice;
	});
	return found;
}

/**
 * Drop `[data-astro-cid-*]` selectors after those attributes are removed from
 * HTML. The class or element selector that remains is enough to match.
 * Strings and comments stay put.
 */
export function dropCssAttributeSelectors(css: string, attrNames: string[]): string {
	if (attrNames.length === 0) return css;
	const pattern = new RegExp(
		`\\[\\s*(?:${alternation(attrNames)})(?![A-Za-z0-9_-])[^\\]]*\\]`,
		'g',
	);
	return walkCss(css, (kind, slice) => {
		if (kind !== 'selector') return slice;
		pattern.lastIndex = 0;
		return slice.replace(pattern, '');
	});
}

/**
 * Replace scope names in one pass. Strings and comments stay put. `url()` is
 * not scanned for classes, but `#id` inside it is a reference and is renamed.
 * Id selectors are renamed only outside declarations, so `color:#fff` remains
 * a color.
 */
export function renameCssScopes(
	css: string,
	shortByOriginal: Map<string, string>,
	classNames: string[],
	idNames: string[],
	attrNames: string[],
): string {
	const selectorPattern = scopePattern(classNames, idNames, attrNames, true);
	const declarationPattern = scopePattern(classNames, idNames, attrNames, false);
	const hashPattern = idNames.length
		? new RegExp(`#(${alternation(idNames)})(?![A-Za-z0-9_-])`, 'g')
		: null;

	const rewrite = (pattern: RegExp, code: string): string => {
		pattern.lastIndex = 0;
		return code.replace(pattern, (...args: [string, ...unknown[]]) => {
			const groups = args.at(-1) as Record<string, string | undefined> | undefined;
			if (groups?.class) return `.${shortByOriginal.get(groups.class)}`;
			if (groups?.id) return `#${shortByOriginal.get(groups.id)}`;
			if (groups?.attr) return `[${shortByOriginal.get(groups.attr)}`;
			return args[0];
		});
	};
	const rewriteHashes = (code: string): string => {
		if (!hashPattern) return code;
		hashPattern.lastIndex = 0;
		return code.replace(hashPattern, (_match, name: string) => `#${shortByOriginal.get(name)}`);
	};

	return walkCss(css, (kind, slice) => {
		if (kind === 'url') return rewriteHashes(slice);
		return rewrite(kind === 'selector' ? selectorPattern : declarationPattern, slice);
	});
}
