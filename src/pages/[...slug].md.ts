import type { APIRoute } from 'astro';
import { markdownLinkHeader, markdownPaths, readBlogMarkdown } from '../markdown-source';

export function getStaticPaths() {
	return markdownPaths();
}

export const GET: APIRoute = async ({ props }) => {
	const body = await readBlogMarkdown(props.filePath);
	return new Response(body, {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			Link: markdownLinkHeader(props.id),
		},
	});
};
