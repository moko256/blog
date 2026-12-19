import { defineHastPlugin } from 'satteri';

function loadingAlreadySet(value: unknown): boolean {
	return value !== undefined && value !== null && value !== false;
}

/**
 * Marks Markdown image syntax (`![alt](src)`) for lazy loading.
 *
 * Those images become hast `<img>` elements. Raw HTML in `.md` stays a raw
 * node, and MDX `<img>` / `<Image>` stay JSX, so this visitor leaves them
 * alone. An existing `loading` attribute is kept.
 */
export function lazyImages() {
	return defineHastPlugin({
		name: 'lazy-images',
		element: {
			filter: ['img'],
			visit(node, ctx) {
				if (loadingAlreadySet(node.properties?.loading)) return;
				ctx.setProperty(node, 'loading', 'lazy');
			},
		},
	});
}
