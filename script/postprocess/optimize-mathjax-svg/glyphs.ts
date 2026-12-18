import { toHtml } from 'hast-util-to-html';
import { visit, SKIP } from 'unist-util-visit';
import type { Element, Properties } from 'hast';

/**
 * MathJax local font cache ids look like `MJX-3-NCM-I-1D452`: an equation
 * counter, then the glyph name. The glyph name is stable across formulas.
 */
const LOCAL_GLYPH_ID = /^MJX-\d+-(.+)$/;
const LOCAL_GLYPH_REFERENCE = /MJX-\d+-/;

function stringProperty(node: Element, key: string): string | undefined {
	const value = node.properties?.[key];
	return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function referencesMathJaxGlyph(node: Element): boolean {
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
 */
function contentSignature(node: Element): string {
	const properties = Object.fromEntries(
		Object.entries(node.properties ?? {})
			.filter(([key, value]) => key !== 'id' && value !== undefined && value !== null)
			.sort(([left], [right]) => left.localeCompare(right)),
	);
	return toHtml({
		type: 'element',
		tagName: node.tagName,
		properties: properties as Properties,
		children: node.children,
	});
}

function rewriteLocalGlyphReferences(node: Element): void {
	for (const [key, value] of Object.entries(node.properties ?? {})) {
		if (typeof value !== 'string' || !value.includes('#MJX-')) continue;
		node.properties[key] = value.replace(/#MJX-\d+-/g, '#MJX-');
	}
}

/**
 * Turn per-equation MathJax glyph paths into groups that share a glyph id.
 * `<path id="MJX-2-NCM-I-1D452">` becomes `<g id="MJX-NCM-I-1D452"><path>`.
 */
export function shareMathGlyphGroups(svg: Element): void {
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
		(parent.children as Element[])[index] = {
			type: 'element',
			tagName: 'g',
			properties: { id: shared },
			children: [node],
		};
	});
}

function hasElementChild(node: Element): boolean {
	return node.children.some((child) => child.type === 'element');
}

/**
 * Remove a MathJax `<g>` the second time its id and content have already
 * appeared. The first group stays, so `href="#id"` keeps resolving. Surviving
 * glyph ids are shortened once per page; every `<use>` is pointed at that id.
 */
export function purgeDuplicateGroups(svgs: Element[]): number {
	const seen = new Map<string, string>();
	const short = new Map<string, string>();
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
