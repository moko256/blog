import path from 'node:path';
import { PurgeCSS } from 'purgecss';
import { visit } from 'unist-util-visit';
import type { Element, Root } from 'hast';
import { formatChange } from '../format-change.ts';
import { stringifyHtmlDocument } from '../html.ts';
import { dropUnusedKisoPseudoElements } from '../drop-unused-kiso-pseudos.ts';
import { transformCss } from '../lightning.ts';
import type { HtmlPluginTransformer } from '../plugins.ts';
import { mergeCss } from './css.ts';

function styleText(node: Element): string | null {
	let text = '';
	for (const child of node.children) {
		if (child.type !== 'text') return null;
		text += child.value;
	}
	return text;
}

/**
 * PurgeCSS reads every word of its content. Style text would keep the
 * selectors it is supposed to judge, so the style bodies are left out.
 */
function htmlWithoutStyleText(tree: Root): string {
	const saved: { node: Element; children: Element['children'] }[] = [];
	visit(tree, 'element', (node) => {
		if (node.tagName !== 'style') return;
		saved.push({ node, children: node.children });
		node.children = [];
	});
	const html = stringifyHtmlDocument(tree);
	for (const item of saved) item.node.children = item.children;
	return html;
}

/**
 * Merge style rules that share a selector in the same hierarchy, then pass
 * that CSS through PurgeCSS, drop kiso.css pseudo-elements the page cannot
 * match, run the result through LightningCSS, and write it back onto the
 * same `<style>`.
 *
 * A hierarchy is one stylesheet block: the top of a `<style>`, or the body of
 * one at-rule. The same selector later in that block is folded into the first
 * rule, declarations kept in source order. A second `@media` is not pulled
 * forward, so rules between the two blocks stay between them.
 */
export function mergeAttributeStyles(): HtmlPluginTransformer {
	return async function mergeAttributeStylesTransformer(tree, file) {
		const styles: Element[] = [];
		visit(tree, 'element', (node) => {
			if (node.tagName === 'style') styles.push(node);
		});

		const jobs: { node: Element; text: string }[] = [];
		for (const node of styles) {
			const text = styleText(node);
			if (text === null || text.length === 0) continue;
			jobs.push({ node, text });
		}
		if (jobs.length === 0) return;

		const content = htmlWithoutStyleText(tree);
		let before = 0;
		let after = 0;
		let rejected = 0;
		let changed = false;

		for (const job of jobs) {
			const merged = mergeCss(job.text);
			const [result] = await new PurgeCSS().purge({
				content: [{ raw: content, extension: 'html' }],
				css: [{ raw: merged }],
				rejected: true,
			});
			const next = transformCss(dropUnusedKisoPseudoElements(result!.css ?? '', tree));
			rejected += result!.rejected?.length ?? 0;
			before += Buffer.byteLength(job.text);
			after += Buffer.byteLength(next);
			if (next !== job.text) {
				job.node.children = [{ type: 'text', value: next }];
				changed = true;
			}
		}

		if (!changed) return;
		file.data.changed = true;
		const relative = path.relative(file.cwd, file.path);
		console.log(`${relative}  attribute styles  ${formatChange(before, after)}  rejected ${rejected}`);
	};
}
