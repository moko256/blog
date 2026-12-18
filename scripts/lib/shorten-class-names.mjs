import path from 'node:path';
import { EXIT, visit } from 'unist-util-visit';

/** @import { Element, Root, Text } from 'hast' */

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

/**
 * Generated names are written as ids, classes, and attribute names. Skip
 * JavaScript reserved words, CSS keywords, and HTML attributes that would
 * change the element if they appeared on it.
 */
const RESERVED = new Set([
	'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
	'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if',
	'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private',
	'protected', 'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try',
	'typeof', 'var', 'void', 'while', 'with', 'yield',
	'and', 'or', 'not', 'only', 'from', 'to', 'initial', 'inherit', 'unset', 'revert', 'none', 'auto',
	'important', 'layer', 'any', 'all',
	'id', 'style', 'title', 'role', 'name', 'type', 'is', 'slot', 'open', 'hidden', 'lang', 'dir',
	'inert', 'form', 'href', 'src', 'alt', 'rel', 'media', 'nonce', 'cite', 'label', 'span', 'value',
	'checked', 'disabled', 'selected', 'required', 'readonly', 'placeholder', 'content', 'action',
	'method', 'target', 'async', 'defer', 'loop', 'muted', 'poster', 'preload', 'autoplay', 'controls',
	'scoped', 'reversed', 'start', 'high', 'low', 'optimum', 'wrap', 'rows', 'cols', 'accept',
	'capture', 'list', 'size', 'width', 'height', 'kind', 'srclang', 'coords', 'shape', 'download',
	'ping', 'enctype', 'novalidate', 'autofocus', 'default', 'popover', 'part', 'draggable',
	'spellcheck', 'translate', 'accesskey', 'tabindex', 'itemscope', 'itemtype', 'itemprop', 'itemid',
	'itemref', 'charset', 'integrity', 'srcset', 'sizes', 'crossorigin', 'referrerpolicy',
	'contenteditable', 'autocomplete', 'multiple', 'pattern', 'min', 'max', 'step',
]);

/**
 * @param {number} index
 * @returns {string}
 */
function encodeName(index) {
	let n = index + 1;
	let name = '';
	while (n > 0) {
		n -= 1;
		name = ALPHABET[n % 26] + name;
		n = Math.floor(n / 26);
	}
	return name;
}

/**
 * Bijective base-26, skipping reserved words: 0 → a, 25 → z, 26 → aa.
 * First-seen names get the shortest ones.
 * @param {number} ordinal
 * @returns {string}
 */
export function scopeName(ordinal) {
	let index = 0;
	let seen = 0;
	for (;;) {
		const name = encodeName(index);
		index += 1;
		if (RESERVED.has(name)) continue;
		if (seen === ordinal) return name;
		seen += 1;
	}
}

/**
 * @param {Element} node
 * @returns {string}
 */
function scriptType(node) {
	const type = node.properties?.type;
	return typeof type === 'string' ? type.trim().toLowerCase() : '';
}

/**
 * A `script` tag contains JavaScript unless its type is a data block
 * (`application/ld+json`, `importmap`, and similar).
 * @param {Element} node
 * @returns {boolean}
 */
function scriptContainsJavaScript(node) {
	const type = scriptType(node);
	if (type === '' || type === 'module') return true;
	return type.endsWith('javascript') || type.endsWith('ecmascript');
}

/**
 * @param {Element} node
 * @returns {boolean}
 */
function elementContainsJavaScript(node) {
	if (node.tagName === 'script' && scriptContainsJavaScript(node)) return true;

	for (const [key, value] of Object.entries(node.properties ?? {})) {
		if (/^on[a-z]/i.test(key) && value != null && value !== false) return true;
		if (typeof value !== 'string') continue;
		if (!/^(href|src|action|formaction|xlinkHref|poster)$/i.test(key)) continue;
		if (/^\s*javascript:/i.test(value)) return true;
	}
	return false;
}

/**
 * @param {Element} node
 * @returns {string[]}
 */
function classNamesOf(node) {
	const value = node.properties?.className;
	if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
	if (!Array.isArray(value)) return [];
	return value.filter((item) => typeof item === 'string' && item.length > 0);
}

/**
 * `data-astro-cid-*` is the attribute that scopes a style. hast stores it in
 * camel case (`dataAstroCidAb12`, or `dataAstroCid-5abc` when the suffix
 * starts with a digit).
 * @param {string} property
 * @returns {string | undefined}
 */
function astroAttributeName(property) {
	const name = property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
	return name.startsWith('data-astro-cid-') ? name : undefined;
}

/**
 * @param {{ order: string[], kinds: Map<string, Set<'id' | 'class' | 'attr'>> }} found
 * @param {string} name
 * @param {'id' | 'class' | 'attr'} kind
 */
function noteName(found, name, kind) {
	let kinds = found.kinds.get(name);
	if (!kinds) {
		kinds = new Set();
		found.kinds.set(name, kinds);
		found.order.push(name);
	}
	kinds.add(kind);
}

/**
 * Id, then classes, then Astro scope attributes. That type order is the
 * appearance order used to hand out short names.
 * @param {Element} node
 * @param {{ order: string[], kinds: Map<string, Set<'id' | 'class' | 'attr'>> }} found
 */
function readScopeNames(node, found) {
	const id = node.properties?.id;
	if (typeof id === 'string' && id.length > 0) noteName(found, id, 'id');
	for (const name of classNamesOf(node)) noteName(found, name, 'class');
	for (const key of Object.keys(node.properties ?? {})) {
		const attr = astroAttributeName(key);
		if (attr) noteName(found, attr, 'attr');
	}
}

/**
 * @param {string} value
 * @returns {string}
 */
function escapeRegExp(value) {
	return value.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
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
 * @param {string} css
 * @param {number} index index of `u` in `url(`
 * @returns {number}
 */
function endOfUrl(css, index) {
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

/**
 * @param {string[]} names
 * @returns {string}
 */
function alternation(names) {
	if (names.length === 0) return '(?!)';
	return [...names].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
}

/**
 * @param {string[]} classNames
 * @param {string[]} idNames
 * @param {string[]} attrNames
 * @param {boolean} includeIds
 * @returns {RegExp}
 */
function scopePattern(classNames, idNames, attrNames, includeIds) {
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
 * @param {string} prelude
 * @returns {boolean}
 */
function isGroupingAtRule(prelude) {
	const text = prelude.replace(/\/\*[\s\S]*?\*\//g, ' ').trim().toLowerCase();
	return /^@(?:-webkit-|-moz-)?(?:media|supports|container|layer|scope|document|starting-style|keyframes)\b/.test(
		text,
	);
}

/**
 * Replace scope names in one pass. Strings and comments stay put. `url()` is
 * not scanned for classes, but `#id` inside it is a reference and is renamed.
 * Id selectors are renamed only outside declarations, so `color:#fff` remains
 * a color.
 * @param {string} css
 * @param {Map<string, string>} shortByOriginal
 * @param {string[]} classNames
 * @param {string[]} idNames
 * @param {string[]} attrNames
 * @returns {string}
 */
function renameCssScopes(css, shortByOriginal, classNames, idNames, attrNames) {
	const selectorPattern = scopePattern(classNames, idNames, attrNames, true);
	const declarationPattern = scopePattern(classNames, idNames, attrNames, false);
	const hashPattern = idNames.length
		? new RegExp(`#(${alternation(idNames)})(?![A-Za-z0-9_-])`, 'g')
		: null;

	/**
	 * @param {RegExp} pattern
	 * @param {string} code
	 * @returns {string}
	 */
	const rewrite = (pattern, code) => {
		pattern.lastIndex = 0;
		return code.replace(pattern, (...args) => {
			const groups = /** @type {Record<string, string | undefined>} */ (args.at(-1));
			if (groups?.class) return `.${shortByOriginal.get(groups.class)}`;
			if (groups?.id) return `#${shortByOriginal.get(groups.id)}`;
			if (groups?.attr) return `[${shortByOriginal.get(groups.attr)}`;
			return args[0];
		});
	};
	/** @param {string} code */
	const rewriteHashes = (code) => {
		if (!hashPattern) return code;
		hashPattern.lastIndex = 0;
		return code.replace(hashPattern, (_match, name) => `#${shortByOriginal.get(name)}`);
	};

	let out = '';
	let codeStart = 0;
	let boundary = 0;
	let i = 0;
	/** @type {Array<'selector' | 'decl'>} */
	const stack = [];
	const inSelector = () => stack.length === 0 || stack.at(-1) === 'selector';
	const flush = (end) => {
		if (end > codeStart) {
			const slice = css.slice(codeStart, end);
			out += rewrite(inSelector() ? selectorPattern : declarationPattern, slice);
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
				out += rewriteHashes(css.slice(codeStart, i));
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

/**
 * `#id` in an attribute is a reference, except after `:` where it is a color.
 * @param {string} value
 * @param {RegExp | null} hashPattern
 * @param {Map<string, string>} shortByOriginal
 * @returns {string}
 */
function renameHashReferences(value, hashPattern, shortByOriginal) {
	if (!hashPattern || !value.includes('#')) return value;
	hashPattern.lastIndex = 0;
	return value.replace(hashPattern, (match, name, offset, source) => {
		const previous = offset === 0 ? '' : source[offset - 1];
		if (previous === ':') return match;
		return `#${shortByOriginal.get(name)}`;
	});
}

/**
 * @param {Element} node
 * @param {Map<string, string>} shortByOriginal
 * @param {Set<string>} idNames
 * @param {RegExp | null} hashPattern
 * @returns {boolean}
 */
function writeScopeNames(node, shortByOriginal, idNames, hashPattern) {
	const properties = node.properties;
	if (!properties) return false;
	let changed = false;
	/** @type {Element['properties']} */
	const next = {};
	for (const [key, value] of Object.entries(properties)) {
		const attr = astroAttributeName(key);
		if (attr && shortByOriginal.has(attr)) {
			const mapped = shortByOriginal.get(attr) ?? attr;
			next[mapped] = value;
			if (mapped !== attr) changed = true;
			continue;
		}
		if (key === 'id' && typeof value === 'string' && idNames.has(value)) {
			const mapped = shortByOriginal.get(value) ?? value;
			next.id = mapped;
			if (mapped !== value) changed = true;
			continue;
		}
		if (key === 'className') {
			const names = classNamesOf(node);
			if (names.length > 0) {
				const mapped = names.map((name) => shortByOriginal.get(name) ?? name);
				next.className = mapped;
				if (mapped.some((name, index) => name !== names[index])) changed = true;
				continue;
			}
		}
		if (Array.isArray(value)) {
			next[key] = value.map((item) => {
				if (typeof item !== 'string' || !idNames.has(item)) return item;
				const mapped = shortByOriginal.get(item) ?? item;
				if (mapped !== item) changed = true;
				return mapped;
			});
			continue;
		}
		if (typeof value === 'string') {
			const mapped = renameHashReferences(value, hashPattern, shortByOriginal);
			next[key] = mapped;
			if (mapped !== value) changed = true;
			continue;
		}
		next[key] = value;
	}
	if (changed) node.properties = next;
	return changed;
}

/**
 * Shorten the attributes that scope CSS, after the rest of HTML optimization.
 *
 * The first walk reads each element in type order — id, then class, then
 * `data-astro-cid-*` — and, if it finds a tag or element that contains
 * JavaScript, stops. Names are then left as they are. Otherwise each distinct
 * name gets a short name in that appearance order, skipping reserved words,
 * and those names are written back onto the same element and into `<style>`.
 * @returns {(tree: Root, file: { path: string, cwd: string, data: Record<string, unknown> }) => void}
 */
export function shortenClassNames() {
	/**
	 * @param {Root} tree
	 * @param {{ path: string, cwd: string, data: Record<string, unknown> }} file
	 */
	return function shortenClassNamesTransformer(tree, file) {
		const found = {
			/** @type {string[]} */
			order: [],
			/** @type {Map<string, Set<'id' | 'class' | 'attr'>>} */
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

		/** @type {Map<string, string>} */
		const shortByOriginal = new Map();
		for (let index = 0; index < found.order.length; index += 1) {
			shortByOriginal.set(found.order[index], scopeName(index));
		}

		/** @type {string[]} */
		const classNames = [];
		/** @type {string[]} */
		const idNames = [];
		/** @type {string[]} */
		const attrNames = [];
		const idSet = new Set();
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
		const hashPattern = idNames.length
			? new RegExp(`#(${alternation(idNames)})(?![A-Za-z0-9_-])`, 'g')
			: null;

		let mutated = false;
		visit(tree, 'element', (node) => {
			if (writeScopeNames(node, shortByOriginal, idSet, hashPattern)) mutated = true;
			if (node.tagName !== 'style') return;
			for (const child of node.children) {
				if (child.type !== 'text') continue;
				const next = renameCssScopes(
					/** @type {Text} */ (child).value,
					shortByOriginal,
					classNames,
					idNames,
					attrNames,
				);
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
