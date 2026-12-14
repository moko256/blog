import path from 'node:path';
import { EXIT, visit } from 'unist-util-visit';

/** @import { Element, Root, Text } from 'hast' */

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

/**
 * Bijective base-26: 0 → a, 25 → z, 26 → aa. First-seen classes get the
 * shortest names.
 * @param {number} index
 * @returns {string}
 */
function shortClassName(index) {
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
 * Replace `.class` selectors in one pass. Strings, comments, and `url()` are
 * left alone so a class name inside `content` or a font path stays put.
 * @param {string} css
 * @param {Map<string, string>} shortByOriginal
 * @returns {string}
 */
function renameCssClasses(css, shortByOriginal) {
	const names = [...shortByOriginal.keys()].sort((a, b) => b.length - a.length);
	const pattern = new RegExp(`\\.(${names.map(escapeRegExp).join('|')})(?![A-Za-z0-9_-])`, 'g');
	/** @param {string} code */
	const rewrite = (code) => code.replace(pattern, (_match, name) => `.${shortByOriginal.get(name)}`);

	let out = '';
	let codeStart = 0;
	let i = 0;
	const flush = (end) => {
		if (end > codeStart) out += rewrite(css.slice(codeStart, end));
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
				out += css.slice(codeStart, i);
				codeStart = i;
				continue;
			}
		}
		i += 1;
	}
	flush(css.length);
	return out;
}

/**
 * Shorten class names after the rest of HTML optimization.
 *
 * The first walk collects classes in document order and, if it finds a tag or
 * element that contains JavaScript, stops. Class names are then left as they
 * are. Otherwise each class gets a short name in the order it first appeared,
 * and those names are written back onto elements and into `<style>` selectors.
 * @returns {(tree: Root, file: { path: string, cwd: string, data: Record<string, unknown> }) => void}
 */
export function shortenClassNames() {
	/**
	 * @param {Root} tree
	 * @param {{ path: string, cwd: string, data: Record<string, unknown> }} file
	 */
	return function shortenClassNamesTransformer(tree, file) {
		/** @type {string[]} */
		const order = [];
		const seen = new Set();
		let blocked = false;

		visit(tree, 'element', (node) => {
			if (elementContainsJavaScript(node)) {
				blocked = true;
				return EXIT;
			}
			for (const name of classNamesOf(node)) {
				if (seen.has(name)) continue;
				seen.add(name);
				order.push(name);
			}
		});

		const relative = path.relative(file.cwd, file.path);
		if (blocked) {
			console.log(`${relative}  classes unchanged (javascript)`);
			return;
		}
		if (order.length === 0) return;

		/** @type {Map<string, string>} */
		const shortByOriginal = new Map();
		for (let index = 0; index < order.length; index += 1) {
			shortByOriginal.set(order[index], shortClassName(index));
		}

		let mutated = false;
		visit(tree, 'element', (node) => {
			const names = classNamesOf(node);
			if (names.length > 0 && node.properties) {
				const next = names.map((name) => shortByOriginal.get(name) ?? name);
				if (next.some((name, index) => name !== names[index])) {
					node.properties.className = next;
					mutated = true;
				}
			}
			if (node.tagName !== 'style') return;
			for (const child of node.children) {
				if (child.type !== 'text') continue;
				const next = renameCssClasses(/** @type {Text} */ (child).value, shortByOriginal);
				if (next !== child.value) {
					child.value = next;
					mutated = true;
				}
			}
		});

		if (!mutated) return;
		file.data.changed = true;
		console.log(`${relative}  classes  ${order.length}`);
	};
}
