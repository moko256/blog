import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { activityPubNote, activityPubPath, serializeActivityPub } from '../activitypub';
import { absoluteUrl, withBase } from '../paths';

type Props = {
	id: string;
	title: string;
	published: string;
	updated?: string;
};

export async function getStaticPaths() {
	const posts = await getCollection('blog');
	return posts.map((post) => ({
		params: { slug: post.id },
		props: {
			id: post.id,
			title: post.data.title,
			published: post.data.pubDate.toISOString(),
			updated: post.data.updatedDate?.toISOString(),
		} satisfies Props,
	}));
}

export const GET: APIRoute<Props> = ({ props, site }) => {
	if (!site) throw new Error('site is not configured');
	const note = activityPubNote({
		id: absoluteUrl(site, activityPubPath(props.id)),
		url: absoluteUrl(site, `${props.id}/`),
		title: props.title,
		published: new Date(props.published),
		updated: props.updated ? new Date(props.updated) : undefined,
	});
	return new Response(serializeActivityPub(note), {
		headers: {
			'Content-Type':
				'application/ld+json; profile="https://www.w3.org/ns/activitystreams"; charset=utf-8',
			Link: `<${withBase(`${props.id}/`)}>; rel="alternate"; type="text/html"`,
		},
	});
};
