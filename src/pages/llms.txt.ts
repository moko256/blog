import type { APIRoute } from 'astro';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { renderLlmsTxt } from '../llms';
import { llmsPostLinks } from '../markdown-source';
import { withBase } from '../paths';

export const GET: APIRoute = async () => {
	const body = renderLlmsTxt({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		posts: await llmsPostLinks(),
	});
	return new Response(body, {
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			Link: `<${withBase('llms.txt')}>; rel="describedby"`,
		},
	});
};
