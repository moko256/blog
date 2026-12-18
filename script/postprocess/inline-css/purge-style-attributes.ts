import { PurgeCSS } from 'purgecss';
import { visit } from 'unist-util-visit';
import type { Element, Properties, Root } from 'hast';
import { stringifyHtmlDocument } from '../html.ts';
import { styleElementFromCss } from './stylesheets.ts';

const CLASS_PREFIX = 'pc-';

/**
 * Declarations that differ only by whitespace or property order share one key.
 */
export function canonicalStyle(style: string): string {
	const declarations: string[] = [];
	for (const part of style.split(';')) {
		const trimmed = part.trim();
		if (!trimmed) continue;
		const colon = trimmed.indexOf(':');
		if (colon === -1) continue;
		const property = trimmed.slice(0, colon).trim().toLowerCase();
		const value = trimmed.slice(colon + 1).trim().replace(/\s+/g, ' ');
		if (!property || !value) continue;
		declarations.push(`${property}:${value}`);
	}
	declarations.sort();
	return declarations.join(';');
}

function addClassName(properties: Properties | undefined, className: string): void {
	if (!properties) {
		return;
	}
	const current = properties.className as string | Array<string> | undefined;
	if (current === undefined) {
		(properties as unknown as { className: string }).className = className;
		return;
	}
	if (Array.isArray(current)) {
		current.push(className);
		return;
	}
	(properties as unknown as { className: string }).className = `${current} ${className}`.trim();
}

export async function purgeInlineStyleAttributes(tree: Root): Promise<{
	styleAttrBytesBefore: number;
	styleAttrBytesAfter: number;
	occurrences: number;
	uniqueStyles: number;
	rejected: number;
} | null> {
	const styleToIndex = new Map<string, number>();
	const selectors: string[] = [];
	let styleAttrBytesBefore = 0;
	let classAttrBytesAfter = 0;
	let occurrences = 0;

	visit(tree, 'element', (node) => {
		const style = node.properties?.style;
		if (typeof style !== 'string' || !style.trim()) {
			return;
		}

		const canonical = canonicalStyle(style);
		if (!canonical) return;

		occurrences += 1;
		styleAttrBytesBefore += Buffer.byteLength(` style="${style}"`, 'utf8');

		let index = styleToIndex.get(canonical);
		if (index === undefined) {
			index = styleToIndex.size;
			styleToIndex.set(canonical, index);
			selectors.push(`.${CLASS_PREFIX}${index}{${canonical}}`);
		}

		const className = `${CLASS_PREFIX}${index}`;
		addClassName(node.properties, className);
		classAttrBytesAfter += Buffer.byteLength(` ${className}`, 'utf8');
		delete node.properties.style;
	});

	if (selectors.length === 0) {
		return null;
	}

	const rawCss = selectors.join('');
	const purgeContent = stringifyHtmlDocument(tree);
	const [result] = await new PurgeCSS().purge({
		content: [{ raw: purgeContent, extension: 'html' }],
		css: [{ raw: rawCss }],
		rejected: true,
	});
	const purgedCss = result!.css ?? '';
	const rejected = result!.rejected?.length ?? 0;

	let head: Element | undefined;
	visit(tree, 'element', (node) => {
		if (node.tagName === 'head') {
			head = node;
		}
	});
	if (head && purgedCss) {
		head.children.push(styleElementFromCss(purgedCss));
	}

	const styleTagBytes = purgedCss ? Buffer.byteLength(`<style>${purgedCss}</style>`, 'utf8') : 0;
	const styleAttrBytesAfter = classAttrBytesAfter + styleTagBytes;

	return {
		styleAttrBytesBefore,
		styleAttrBytesAfter,
		occurrences,
		uniqueStyles: selectors.length,
		rejected,
	};
}
