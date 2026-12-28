import { visit } from 'unist-util-visit';
import { transform, type Selector, type SelectorComponent } from 'lightningcss';
import type { Element, Root } from 'hast';

/**
 * Input types whose state is the text-entry type when the attribute is missing
 * or not a known type keyword.
 */
const KNOWN_INPUT_TYPES = new Set([
	'hidden',
	'text',
	'search',
	'tel',
	'url',
	'email',
	'password',
	'date',
	'month',
	'week',
	'time',
	'datetime-local',
	'number',
	'range',
	'color',
	'checkbox',
	'radio',
	'file',
	'submit',
	'image',
	'reset',
	'button',
]);

/** Input types that can show `::placeholder`. */
const PLACEHOLDER_INPUT_TYPES = new Set(['text', 'search', 'tel', 'url', 'email', 'password', 'number']);

export interface PageControls {
	tags: Set<string>;
	inputTypes: Set<string>;
}

function inputTypeOf(node: Element): string {
	const raw = node.properties?.type;
	const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
	if (!value || !KNOWN_INPUT_TYPES.has(value)) return 'text';
	return value;
}

/**
 * Tags and input types that appear as elements in `tree`. Text that merely
 * mentions a tag name does not count.
 */
export function pageControlsIn(tree: Root): PageControls {
	const tags = new Set<string>();
	const inputTypes = new Set<string>();
	visit(tree, 'element', (node) => {
		tags.add(node.tagName);
		if (node.tagName === 'input') inputTypes.add(inputTypeOf(node));
	});
	return { tags, inputTypes };
}

function isPseudoElement(
	component: SelectorComponent | undefined,
	kind: string,
): component is Extract<SelectorComponent, { type: 'pseudo-element' }> {
	return component?.type === 'pseudo-element' && component.kind === kind;
}

function isCustomPseudoElement(component: SelectorComponent | undefined, name: string): boolean {
	return component?.type === 'pseudo-element' && component.kind === 'custom' && component.name === name;
}

function isWhereSingle(component: SelectorComponent | undefined, inner: Selector): boolean {
	if (component?.type !== 'pseudo-class' || component.kind !== 'where') return false;
	if (component.selectors.length !== 1) return false;
	const only = component.selectors[0]!;
	if (only.length !== inner.length) return false;
	return only.every((part, index) => sameComponent(part, inner[index]!));
}

function sameComponent(left: SelectorComponent, right: SelectorComponent): boolean {
	if (left.type !== right.type) return false;
	if (left.type === 'type' && right.type === 'type') return left.name === right.name;
	if (left.type === 'pseudo-class' && right.type === 'pseudo-class') return left.kind === right.kind;
	return false;
}

function isBare(selector: Selector, kind: string): boolean {
	return selector.length === 1 && isPseudoElement(selector[0], kind);
}

/**
 * kiso.css selectors whose match can be decided from tags (and input types).
 * Universal kiso pseudos such as `::before` and bare `::backdrop` are left out.
 */
function unusedKisoSelector(selector: Selector, page: PageControls): boolean {
	if (isBare(selector, 'file-selector-button') || isWhereEnabledFileButton(selector)) {
		return !page.inputTypes.has('file');
	}
	if (isBare(selector, 'placeholder')) {
		if (page.tags.has('textarea')) return false;
		for (const type of page.inputTypes) {
			if (PLACEHOLDER_INPUT_TYPES.has(type)) return false;
		}
		return true;
	}
	if (isBare(selector, 'details-content')) {
		return !page.tags.has('details');
	}
	if (isWhereTagPseudo(selector, 'summary', (last) => isCustomPseudoElement(last, '-webkit-details-marker'))) {
		// A `<details>` without an explicit `<summary>` still has a summary in the DOM.
		return !page.tags.has('summary') && !page.tags.has('details');
	}
	if (isWhereTagPseudo(selector, 'dialog', (last) => isPseudoElement(last, 'backdrop'))) {
		return !page.tags.has('dialog');
	}
	return false;
}

function isWhereEnabledFileButton(selector: Selector): boolean {
	return (
		selector.length === 2 &&
		isWhereSingle(selector[0], [{ type: 'pseudo-class', kind: 'enabled' }]) &&
		isPseudoElement(selector[1], 'file-selector-button')
	);
}

function isWhereTagPseudo(
	selector: Selector,
	tag: string,
	lastMatches: (component: SelectorComponent | undefined) => boolean,
): boolean {
	return selector.length === 2 && isWhereSingle(selector[0], [{ type: 'type', name: tag }]) && lastMatches(selector[1]);
}

/**
 * After PurgeCSS, drop kiso.css pseudo-element selectors that cannot match any
 * element in `tree`. Other selectors, including non-kiso uses of the same
 * pseudo-elements, stay.
 */
export function dropUnusedKisoPseudoElements(css: string, tree: Root): string {
	if (!css) return css;
	const page = pageControlsIn(tree);
	let changed = false;
	const { code } = transform({
		filename: 'style.css',
		code: Buffer.from(css),
		visitor: {
			Rule: {
				style(rule) {
					const kept = rule.value.selectors.filter((selector) => !unusedKisoSelector(selector, page));
					if (kept.length === rule.value.selectors.length) return;
					changed = true;
					if (kept.length === 0) return [];
					rule.value.selectors = kept;
					return rule;
				},
			},
		},
	});
	if (!changed) return css;
	return Buffer.from(code).toString();
}
