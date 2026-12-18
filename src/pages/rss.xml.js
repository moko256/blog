import { getCollection } from 'astro:content';
import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { absoluteUrl } from '../paths';

export async function GET(context) {
	const posts = await getCollection('blog');
	return rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: absoluteUrl(context.site),
		// Channel lastBuildDate is when this feed is generated, not a post date.
		customData: `<lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
		items: posts.map((post) => ({
			...post.data,
			link: absoluteUrl(context.site, `${post.id}/`),
		})),
	});
}
