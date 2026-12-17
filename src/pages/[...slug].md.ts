import type { APIRoute } from 'astro';
import { markdownAliasPaths, markdownLinkHeader, readBlogSource } from '../markdown-source';

export function getStaticPaths() {
	return markdownAliasPaths();
}

export const GET: APIRoute = async ({ props }) => {
	const body = await readBlogSource(props.filePath);
	return new Response(body, {
		headers: {
			'Content-Type': props.contentType,
			Link: markdownLinkHeader(props.id, props.filePath),
		},
	});
};
