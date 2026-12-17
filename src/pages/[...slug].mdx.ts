import type { APIRoute } from 'astro';
import { markdownLinkHeader, mdxSourcePaths, readBlogSource } from '../markdown-source';

export function getStaticPaths() {
	return mdxSourcePaths();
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
