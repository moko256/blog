import type { ElementContent, Root } from 'hast';

interface WithChildren {
	children: ElementContent[];
}

/**
 * MathJax wraps each formula in `<mjx-container>`. That tag is a custom
 * element for the browser typesetter and its stylesheet. This site ships no
 * client JavaScript, and nothing here styles the tag, so the wrapper is unused.
 *
 * `options.skipHtmlTags` is the wrong hook. It only tells that typesetter
 * which tags to skip while searching a page for math, and the default list
 * already includes `mjx-container`. `tex2svg` still emits the wrapper.
 *
 * Speech attributes sit on the wrapper, so this runs after `mathAccessibility`
 * has copied them onto the svg.
 */
function liftMathjaxContainers(parent: WithChildren): void {
	const next: ElementContent[] = [];
	for (const child of parent.children) {
		if (child.type === 'element' && child.tagName === 'mjx-container') {
			liftMathjaxContainers(child);
			next.push(...child.children);
			continue;
		}
		if (child.type === 'element') liftMathjaxContainers(child);
		next.push(child);
	}
	parent.children = next;
}

export function unwrapMathjax() {
	return function unwrapMathjaxTransformer(tree: Root): void {
		liftMathjaxContainers(tree);
	};
}
