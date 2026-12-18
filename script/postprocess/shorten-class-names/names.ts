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

function encodeName(index: number): string {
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
 */
export function scopeName(ordinal: number): string {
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
