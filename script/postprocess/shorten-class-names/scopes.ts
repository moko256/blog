import type { Element, Properties } from 'hast';

export type ScopeKind = 'id' | 'class' | 'attr';

export interface ScopeNames {
	order: string[];
	kinds: Map<string, Set<ScopeKind>>;
}

function scriptType(node: Element): string {
	const type = node.properties?.type;
	return typeof type === 'string' ? type.trim().toLowerCase() : '';
}

/**
 * A `script` tag contains JavaScript unless its type is a data block
 * (`application/ld+json`, `importmap`, and similar).
 */
function scriptContainsJavaScript(node: Element): boolean {
	const type = scriptType(node);
	if (type === '' || type === 'module') return true;
	return type.endsWith('javascript') || type.endsWith('ecmascript');
}

export function elementContainsJavaScript(node: Element): boolean {
	if (node.tagName === 'script' && scriptContainsJavaScript(node)) return true;

	for (const [key, value] of Object.entries(node.properties ?? {})) {
		if (/^on[a-z]/i.test(key) && value != null && value !== false) return true;
		if (typeof value !== 'string') continue;
		if (!/^(href|src|action|formaction|xlinkHref|poster)$/i.test(key)) continue;
		if (/^\s*javascript:/i.test(value)) return true;
	}
	return false;
}

function classNamesOf(node: Element): string[] {
	const value = node.properties?.className as string | Array<string | number> | undefined;
	if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

/**
 * hast stores id-list attributes as arrays (`htmlFor`, `ariaLabelledBy`, …).
 * A string value that equals an id is also treated as a reference.
 */
const ID_LIST_PROPERTIES = new Set([
	'htmlFor',
	'ariaActiveDescendant',
	'ariaControls',
	'ariaDescribedBy',
	'ariaDetails',
	'ariaErrorMessage',
	'ariaFlowTo',
	'ariaLabelledBy',
	'ariaOwns',
	'headers',
	'itemRef',
	'form',
	'list',
]);

/**
 * `data-astro-cid-*` is the attribute that scopes a style. hast stores it in
 * camel case (`dataAstroCidAb12`, or `dataAstroCid-5abc` when the suffix
 * starts with a digit).
 */
function astroAttributeName(property: string): string | undefined {
	const name = property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
	return name.startsWith('data-astro-cid-') ? name : undefined;
}

function noteName(found: ScopeNames, name: string, kind: ScopeKind): void {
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
 */
export function readScopeNames(node: Element, found: ScopeNames): void {
	const id = node.properties?.id;
	if (typeof id === 'string' && id.length > 0) noteName(found, id, 'id');
	for (const name of classNamesOf(node)) noteName(found, name, 'class');
	for (const key of Object.keys(node.properties ?? {})) {
		const attr = astroAttributeName(key);
		if (attr) noteName(found, attr, 'attr');
	}
}

/**
 * `#id` in an attribute is a reference, except after `:` where it is a color.
 */
function renameHashReferences(value: string, hashPattern: RegExp | null, shortByOriginal: Map<string, string>): string {
	if (!hashPattern || !value.includes('#')) return value;
	hashPattern.lastIndex = 0;
	return value.replace(hashPattern, (match, name: string, offset: number, source: string) => {
		const previous = offset === 0 ? '' : source[offset - 1];
		if (previous === ':') return match;
		return `#${shortByOriginal.get(name)}`;
	});
}

function noteHashReferences(
	value: string,
	hashPattern: RegExp | null,
	referenced: Set<string>,
): void {
	if (!hashPattern || !value.includes('#')) return;
	hashPattern.lastIndex = 0;
	value.replace(hashPattern, (match, name: string, offset: number, source: string) => {
		const previous = offset === 0 ? '' : source[offset - 1];
		if (previous !== ':') referenced.add(name);
		return match;
	});
}

/**
 * Ids that HTML still points at: fragment links, SVG `use`, label `for`, and
 * aria id lists. Those ids stay even when CSS does not select them.
 */
export function readIdReferences(
	node: Element,
	idNames: Set<string>,
	referenced: Set<string>,
	hashPattern: RegExp | null,
): void {
	const properties = node.properties;
	if (!properties) return;
	for (const [key, value] of Object.entries(properties)) {
		if (key === 'id') continue;
		if (Array.isArray(value)) {
			for (const item of value) {
				if (typeof item === 'string' && idNames.has(item)) referenced.add(item);
			}
			continue;
		}
		if (typeof value !== 'string') continue;
		if (ID_LIST_PROPERTIES.has(key) && idNames.has(value)) referenced.add(value);
		noteHashReferences(value, hashPattern, referenced);
	}
}

export interface UnusedScopeNames {
	classes: Set<string>;
	ids: Set<string>;
	attrs: Set<string>;
}

export function writeScopeNames(
	node: Element,
	shortByOriginal: Map<string, string>,
	idNames: Set<string>,
	hashPattern: RegExp | null,
	unused: UnusedScopeNames = { classes: new Set(), ids: new Set(), attrs: new Set() },
): boolean {
	const properties = node.properties;
	if (!properties) return false;
	let changed = false;
	const next: Properties = {};
	for (const [key, value] of Object.entries(properties)) {
		const attr = astroAttributeName(key);
		if (attr && (shortByOriginal.has(attr) || unused.attrs.has(attr))) {
			if (unused.attrs.has(attr)) {
				changed = true;
				continue;
			}
			const mapped = shortByOriginal.get(attr) ?? attr;
			// `true` serializes as a boolean attribute (`a`), not `a=""`.
			next[mapped] = true;
			changed = true;
			continue;
		}
		if (key === 'id' && typeof value === 'string' && (shortByOriginal.has(value) || unused.ids.has(value))) {
			if (unused.ids.has(value)) {
				changed = true;
				continue;
			}
			const mapped = shortByOriginal.get(value) ?? value;
			next.id = mapped;
			if (mapped !== value) changed = true;
			continue;
		}
		if (key === 'className') {
			const names = classNamesOf(node);
			if (names.length > 0) {
				const kept = names.filter((name) => !unused.classes.has(name));
				const mapped = kept.map((name) => shortByOriginal.get(name) ?? name);
				if (mapped.length > 0) next.className = mapped;
				if (kept.length !== names.length || mapped.some((name, index) => name !== kept[index])) {
					changed = true;
				}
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
