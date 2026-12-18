import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getCollection } from 'astro:content';
import { llmsHref, sourceExtension, type LlmsLink } from './llms';
import { sourceToMarkdown } from './post-markdown';
import { withBase } from './paths';

export type MarkdownProps = {
	id: string;
	filePath: string;
};

export async function markdownPaths(): Promise<{ params: { slug: string }; props: MarkdownProps }[]> {
	const posts = await getCollection('blog');
	const paths: { params: { slug: string }; props: MarkdownProps }[] = [];
	for (const post of posts) {
		if (!post.filePath || !(await markdownGenerated(post.filePath))) continue;
		paths.push({ params: { slug: post.id }, props: { id: post.id, filePath: post.filePath } });
	}
	return paths;
}

/** Posts only. A failed `.md` render links to that post's HTML page. */
export async function llmsPostLinks(): Promise<LlmsLink[]> {
	const posts = (await getCollection('blog')).sort(
		(a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
	);
	const links: LlmsLink[] = [];
	for (const post of posts) {
		const href = llmsHref(post.id, post.filePath, await markdownGenerated(post.filePath));
		if (!href) continue;
		links.push({ title: post.data.title, href, note: post.data.description });
	}
	return links;
}

export async function markdownGenerated(filePath: string | undefined): Promise<boolean> {
	if (!filePath || !sourceExtension(filePath)) return false;
	try {
		await loadBlogMarkdown(filePath);
		return true;
	} catch {
		return false;
	}
}

export function loadBlogMarkdown(filePath: string): Promise<string> {
	return readBlogMarkdown(filePath);
}

async function readBlogMarkdown(filePath: string): Promise<string> {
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
