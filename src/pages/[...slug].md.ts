import type { APIRoute } from 'astro';
import { loadBlogMarkdown, markdownLinkHeader, markdownPaths } from '../markdown-source';

export function getStaticPaths() {
	return markdownPaths();
}

export const GET: APIRoute = async ({ props }) => {
	const body = await loadBlogMarkdown(props.filePath);
	return new Response(body, {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			Link: markdownLinkHeader(props.id),
		},
	});
};
