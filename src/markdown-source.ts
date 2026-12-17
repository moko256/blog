import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getCollection } from 'astro:content';
import { sourceExtension } from './llms';
import { withBase } from './paths';

export type MarkdownProps = {
	id: string;
	filePath: string;
	contentType: string;
};

/** Every `.md` URL for a post: `id.md`, `id/index.md`, and `id/index.html.md`. */
export async function markdownAliasPaths(): Promise<{ params: { slug: string }; props: MarkdownProps }[]> {
	const posts = await getCollection('blog');
	return posts.flatMap((post) => {
		if (!post.filePath || !sourceExtension(post.filePath)) return [];
		const props: MarkdownProps = {
			id: post.id,
			filePath: post.filePath,
			contentType: 'text/markdown; charset=utf-8',
		};
		return [post.id, `${post.id}/index`, `${post.id}/index.html`].map((slug) => ({
			params: { slug },
			props,
		}));
	});
}

/** Real `.mdx` URL. Only posts whose source file is MDX. */
export async function mdxSourcePaths(): Promise<{ params: { slug: string }; props: MarkdownProps }[]> {
	const posts = await getCollection('blog');
	return posts.flatMap((post) => {
		if (!post.filePath || sourceExtension(post.filePath) !== '.mdx') return [];
		return [
			{
				params: { slug: post.id },
				props: {
					id: post.id,
					filePath: post.filePath,
					contentType: 'text/plain; charset=utf-8',
				},
			},
		];
	});
}

export async function readBlogSource(filePath: string): Promise<string> {
	const blogRoot = path.resolve(process.cwd(), 'blog');
	const full = path.resolve(process.cwd(), filePath);
	const relative = path.relative(blogRoot, full);
	if (relative.startsWith('..') || path.isAbsolute(relative)) {
		throw new Error(`Refusing to read a post source outside blog/: ${filePath}`);
	}
	return readFile(full, 'utf8');
}

export function markdownLinkHeader(id: string, filePath: string): string {
	const links = [
		`<${withBase(`${id}.md`)}>; rel="alternate"; type="text/markdown"`,
		`<${withBase(`${id}/index.md`)}>; rel="alternate"; type="text/markdown"`,
		`<${withBase(`${id}/index.html.md`)}>; rel="alternate"; type="text/markdown"`,
	];
	if (sourceExtension(filePath) === '.mdx') {
		links.unshift(`<${withBase(`${id}.mdx`)}>; rel="alternate"; type="text/plain"`);
	}
	links.push(`<${withBase('llms.txt')}>; rel="describedby"`);
	return links.join(', ');
}
