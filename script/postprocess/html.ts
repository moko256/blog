import { toHtml } from 'hast-util-to-html';
import rehypeParse from 'rehype-parse';
import { unified } from 'unified';
import type { Root } from 'hast';

const parser = unified().use(rehypeParse, { fragment: false });

export function parseHtmlDocument(html: string): Root {
	return parser.parse(html) as Root;
}

export function stringifyHtmlDocument(tree: Root): string {
	return toHtml(tree, { allowDangerousCharacters: true });
}
