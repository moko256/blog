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

export function writeScopeNames(
	node: Element,
	shortByOriginal: Map<string, string>,
	idNames: Set<string>,
	hashPattern: RegExp | null,
): boolean {
	const properties = node.properties;
	if (!properties) return false;
	let changed = false;
	const next: Properties = {};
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
