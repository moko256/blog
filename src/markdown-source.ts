import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getCollection } from 'astro:content';
import { sourceExtension } from './llms';
import { sourceToMarkdown } from './post-markdown';
import { withBase } from './paths';

export type MarkdownProps = {
	id: string;
	filePath: string;
};

export async function markdownPaths(): Promise<{ params: { slug: string }; props: MarkdownProps }[]> {
	const posts = await getCollection('blog');
	return posts.flatMap((post) => {
		const extension = sourceExtension(post.filePath);
		if (!post.filePath || !extension) return [];
		return [{ params: { slug: post.id }, props: { id: post.id, filePath: post.filePath } }];
	});
}

export async function readBlogMarkdown(filePath: string): Promise<string> {
	const extension = sourceExtension(filePath);
	if (!extension) throw new Error(`Not a Markdown source: ${filePath}`);
	const source = await readBlogSource(filePath);
	return sourceToMarkdown(source, extension);
}

export function markdownLinkHeader(id: string): string {
	return [
		`<${withBase(`${id}.md`)}>; rel="alternate"; type="text/markdown"`,
		`<${withBase('llms.txt')}>; rel="describedby"`,
	].join(', ');
}

async function readBlogSource(filePath: string): Promise<string> {
	const blogRoot = path.resolve(process.cwd(), 'blog');
	const full = path.resolve(process.cwd(), filePath);
	const relative = path.relative(blogRoot, full);
	if (relative.startsWith('..') || path.isAbsolute(relative)) {
		throw new Error(`Refusing to read a post source outside blog/: ${filePath}`);
	}
	return readFile(full, 'utf8');
}
