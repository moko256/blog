import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { markdownPublicHref, renderLlmsTxt } from '../llms';
import { withBase } from '../paths';

export const GET: APIRoute = async () => {
	const posts = (await getCollection('blog')).sort(
		(a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
	);
	const body = renderLlmsTxt({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		posts: posts.map((post) => ({
			title: post.data.title,
			href: markdownPublicHref(post.id, post.filePath),
			note: post.data.description,
		})),
		pages: [
			{ title: SITE_TITLE, href: './' },
			{ title: '404 Not Found', href: '404.html' },
		],
	});
	return new Response(body, {
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			Link: `<${withBase('llms.txt')}>; rel="describedby"`,
		},
	});
};
