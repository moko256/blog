import { visit } from 'unist-util-visit';
import type { Element, ElementContent, Root } from 'hast';

export interface MathHtmlFile {
	data: Record<string, unknown>;
}

function textOf(node: Element): string {
	return node.children
		.filter((child) => child.type === 'text')
		.map((child) => child.value)
		.join('')
		.trim();
}

/**
 * MathJax speech hangs the label on `data-semantic-speech-none`. Screen readers
 * do not read that attribute, and the SVG pass drops every `data-*` attribute,
 * so the spoken form is copied into `<title>` and `aria-label` first.
 * A second pass has already dropped the attribute, so an existing title stays.
 */
function accessibleName(tree: Root, file: MathHtmlFile): string | undefined {
	let spoken: string | undefined;
	let title: string | undefined;
	visit(tree, 'element', (node) => {
		if (!spoken) {
			const value = node.properties?.dataSemanticSpeechNone;
			if (typeof value === 'string' && value.trim()) spoken = value.trim();
		}
		if (!title && node.tagName === 'title') {
			const value = textOf(node);
			if (value) title = value;
		}
	});
	if (spoken) return spoken;
	if (title) return title;
	const tex = file.data.tex;
	return typeof tex === 'string' && tex.trim() ? tex.trim() : undefined;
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
 * Give each formula SVG an accessible name from MathJax speech.
 * The name falls back to the TeX source when speech did not run.
 * Same shape as the HTML postprocess plugins: call it to get a transformer.
 */
export function mathAccessibility() {
	return function mathAccessibilityTransformer(tree: Root, file: MathHtmlFile): void {
		const name = accessibleName(tree, file);
		visit(tree, 'element', (node) => {
			stripDataAttributes(node);
			if (!name || node.tagName !== 'svg') return;
			node.properties ??= {};
			node.properties.ariaLabel = name;
			if (node.properties.role === undefined) node.properties.role = 'img';
			node.children = node.children.filter(
				(child) => !(child.type === 'element' && child.tagName === 'title'),
			);
			node.children.unshift(titleElement(name));
		});
	};
}
