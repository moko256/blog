import { visit } from 'unist-util-visit';
import type { Element, ElementContent, Root } from 'hast';

export interface MathHtmlFile {
	data: Record<string, unknown>;
}

/**
 * MathJax's explorer describes an expression with these aria attributes.
 * `aria-roledescription` is the default "math". The braille role description
 * is the blank cell MathJax uses so a braille display does not spell that word.
 * https://docs.mathjax.org/en/v4.0/basic/accessibility.html
 */
const ROLE_DESCRIPTION = 'math';
const BRAILLE_ROLE_DESCRIPTION = '\u2800';

function stringProperty(node: Element, key: string): string | undefined {
	const value = node.properties?.[key];
	return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function firstProperty(tree: Root, key: string): string | undefined {
	let found: string | undefined;
	visit(tree, 'element', (node) => {
		if (found) return;
		found = stringProperty(node, key);
	});
	return found;
}

function isDataAttribute(key: string): boolean {
	return key.startsWith('data-') || /^data[A-Z]/.test(key);
}

function stripDataAttributes(node: Element): void {
	if (!node.properties) return;
	for (const key of Object.keys(node.properties)) {
		if (isDataAttribute(key)) delete node.properties[key];
	}
}

function titleElement(name: string): ElementContent {
	return {
		type: 'element',
		tagName: 'title',
		properties: {},
		children: [{ type: 'text', value: name }],
	};
}

/**
 * Speech and braille arrive as `data-semantic-*`. Screen readers read
 * `aria-label` and `aria-braillelabel`, and the SVG pass drops `data-*`,
 * so those values are copied onto each formula svg. `<title>` stays the
 * TeX source, separate from the spoken name. The selectable TeX text
 * carries the same source.
 * Same shape as the HTML postprocess plugins: call it to get a transformer.
 */
export function mathAccessibility() {
	return function mathAccessibilityTransformer(tree: Root, file: MathHtmlFile): void {
		const tex = typeof file.data.tex === 'string' ? file.data.tex.trim() : '';
		const spoken =
			firstProperty(tree, 'dataSemanticSpeechNone') ?? firstProperty(tree, 'ariaLabel') ?? (tex || undefined);
		const braille =
			firstProperty(tree, 'dataSemanticBraille') ??
			firstProperty(tree, 'aria-braillelabel') ??
			firstProperty(tree, 'ariaBrailleLabel');

		visit(tree, 'element', (node) => {
			stripDataAttributes(node);
			if (node.tagName !== 'svg') return;
			node.properties ??= {};
			if (node.properties.role === undefined) node.properties.role = 'img';
			node.children = node.children.filter(
				(child) => !(child.type === 'element' && child.tagName === 'title'),
			);
			if (tex) node.children.unshift(titleElement(tex));
			if (!spoken) return;
			node.properties.ariaLabel = spoken;
			node.properties.ariaRoleDescription = ROLE_DESCRIPTION;
			if (!braille) return;
			// These two names are not in the HTML property list, so the hyphenated
			// form is what gets written. The camelCase form is dropped by SVGO.
			node.properties['aria-braillelabel'] = braille;
			node.properties['aria-brailleroledescription'] = BRAILLE_ROLE_DESCRIPTION;
		});
	};
}
