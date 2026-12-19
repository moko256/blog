import rehypeParse from 'rehype-parse';
import { unified } from 'unified';
import type { Element, ElementContent, Root } from 'hast';
import { SITE_AUTHOR, SITE_DESCRIPTION, SITE_LANG, SITE_TITLE } from './consts';

/**
 * Blog and BlogPosting JSON-LD from values the site already renders.
 * The page keeps the canonical URL as its @id. The blog and each posting add a
 * fragment so they do not share that @id.
 */

const BLOG_FRAGMENT = 'blog';
const WEBSITE_FRAGMENT = 'website';
const POSTING_FRAGMENT = 'blogposting';
const ITEM_LIST_FRAGMENT = 'itemlist';
const ITEM_LIST_ORDER = 'https://schema.org/ItemListOrderDescending';

const ENCODING_FORMAT: Record<string, string> = {
	avif: 'image/avif',
	gif: 'image/gif',
	jpeg: 'image/jpeg',
	jpg: 'image/jpeg',
	png: 'image/png',
	svg: 'image/svg+xml',
	webp: 'image/webp',
};

const fragmentParser = unified().use(rehypeParse, { fragment: true });

export interface JsonLdPost {
	id: string;
	title: string;
	description: string;
	pubDate: Date;
	updatedDate?: Date;
	images?: JsonLdImage[];
}

export interface JsonLdImage {
	'@type': 'ImageObject';
	contentUrl: string;
	caption?: string;
	encodingFormat?: string;
}

export interface JsonLdDocument {
	'@context': 'https://schema.org';
	'@graph': object[];
}

interface IdRef {
	'@id': string;
}

interface PersonNode {
	'@type': 'Person';
	name: string;
}

/** Same calendar day as `<time datetime>` in FormattedDate.astro. */
function isoDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function comparePostsByDateDesc(a: { pubDate: Date }, b: { pubDate: Date }): number {
	return b.pubDate.valueOf() - a.pubDate.valueOf();
}

function rootOf(blogRoot: string): string {
	return blogRoot.endsWith('/') ? blogRoot : `${blogRoot}/`;
}

function nodeId(url: string, fragment: string): string {
	const next = new URL(url);
	next.hash = fragment;
	return next.href;
}

function postingUrl(blogRoot: string, id: string): string {
	return new URL(`${id}/`, rootOf(blogRoot)).href;
}

function urlForPost(blogRoot: string, post: { id: string }, current?: { id: string; url: string }): string {
	if (current && current.id === post.id) return current.url;
	return postingUrl(blogRoot, post.id);
}

function authorNode(): PersonNode {
	return { '@type': 'Person', name: SITE_AUTHOR };
}

function websiteNode(blogRoot: string) {
	const url = rootOf(blogRoot);
	return {
		'@type': 'WebSite' as const,
		'@id': nodeId(url, WEBSITE_FRAGMENT),
		name: SITE_TITLE,
		description: SITE_DESCRIPTION,
		url,
		inLanguage: SITE_LANG,
	};
}

function blogNode(blogRoot: string, posts: readonly JsonLdPost[], current?: { id: string; url: string }) {
	const url = rootOf(blogRoot);
	const websiteId = nodeId(url, WEBSITE_FRAGMENT);
	return {
		'@type': 'Blog' as const,
		'@id': nodeId(url, BLOG_FRAGMENT),
		name: SITE_TITLE,
		description: SITE_DESCRIPTION,
		url,
		inLanguage: SITE_LANG,
		author: authorNode(),
		isPartOf: { '@id': websiteId } satisfies IdRef,
		blogPost: [...posts]
			.sort(comparePostsByDateDesc)
			.map((post) => ({ '@id': nodeId(urlForPost(blogRoot, post, current), POSTING_FRAGMENT) })),
	};
}

function shortPosting(blogRoot: string, post: JsonLdPost) {
	const url = postingUrl(blogRoot, post.id);
	return {
		'@type': 'BlogPosting' as const,
		'@id': nodeId(url, POSTING_FRAGMENT),
		url,
		name: post.title,
		description: post.description,
		datePublished: isoDate(post.pubDate),
		author: authorNode(),
	};
}

function imageValue(images: JsonLdImage[]): JsonLdImage | JsonLdImage[] {
	return images.length === 1 ? images[0] : images;
}

function fullPosting(post: JsonLdPost, url: string) {
	return {
		'@type': 'BlogPosting' as const,
		'@id': nodeId(url, POSTING_FRAGMENT),
		headline: post.title,
		datePublished: isoDate(post.pubDate),
		...(post.updatedDate ? { dateModified: isoDate(post.updatedDate) } : {}),
		author: authorNode(),
		...(post.images?.length ? { image: imageValue(post.images) } : {}),
	};
}

export function indexJsonLd(input: { blogRoot: string; canonical: string; posts: readonly JsonLdPost[] }): JsonLdDocument {
	const sorted = [...input.posts].sort(comparePostsByDateDesc);
	const blog = blogNode(input.blogRoot, sorted);
	const website = websiteNode(input.blogRoot);
	return {
		'@context': 'https://schema.org',
		'@graph': [
			{
				'@type': 'CollectionPage',
				'@id': input.canonical,
				name: SITE_TITLE,
				description: SITE_DESCRIPTION,
				url: input.canonical,
				inLanguage: SITE_LANG,
				isPartOf: { '@id': website['@id'] },
				mainEntity: { '@id': blog['@id'] },
			},
			blog,
			{
				'@type': 'ItemList',
				'@id': nodeId(rootOf(input.blogRoot), ITEM_LIST_FRAGMENT),
				itemListOrder: ITEM_LIST_ORDER,
				numberOfItems: sorted.length,
				itemListElement: sorted.map((post, index) => ({
					'@type': 'ListItem' as const,
					position: index + 1,
					name: post.title,
					item: shortPosting(input.blogRoot, post),
				})),
				url: input.canonical,
			},
			website,
		],
	};
}

export function postJsonLd(input: {
	blogRoot: string;
	canonical: string;
	pageTitle: string;
	post: JsonLdPost;
	posts: readonly JsonLdPost[];
}): JsonLdDocument {
	const current = { id: input.post.id, url: input.canonical };
	const posts = input.posts.some((post) => post.id === input.post.id) ? input.posts : [...input.posts, input.post];
	const blog = blogNode(input.blogRoot, posts, current);
	const website = websiteNode(input.blogRoot);
	return {
		'@context': 'https://schema.org',
		'@graph': [
			fullPosting(input.post, input.canonical),
			{
				'@type': 'ItemPage',
				'@id': input.canonical,
				name: input.pageTitle,
				description: input.post.description,
				url: input.canonical,
				inLanguage: SITE_LANG,
				isPartOf: { '@id': website['@id'] },
				mainEntity: { '@id': nodeId(input.canonical, POSTING_FRAGMENT) },
			},
			blog,
			website,
		],
	};
}

const JSON_LD_ESCAPE: Record<string, string> = {
	'&': '\\u0026',
	'<': '\\u003c',
	'>': '\\u003e',
	'\u2028': '\\u2028',
	'\u2029': '\\u2029',
};

/** JSON text safe to place inside `<script type="application/ld+json">`. */
export function serializeJsonLd(data: JsonLdDocument): string {
	return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (char) => JSON_LD_ESCAPE[char]);
}

function propertyString(node: Element, key: string): string | undefined {
	const value = node.properties?.[key];
	if (typeof value === 'string') return value.trim() || undefined;
	if (Array.isArray(value)) {
		const joined = value.filter((item): item is string => typeof item === 'string').join(' ').trim();
		return joined || undefined;
	}
	return undefined;
}

function formatFromPath(path: string): string | undefined {
	const base = path.split(/[#?]/, 1)[0];
	const dot = base.lastIndexOf('.');
	if (dot < 0 || dot < base.lastIndexOf('/')) return undefined;
	return ENCODING_FORMAT[base.slice(dot + 1).toLowerCase()];
}

function encodingFormat(contentUrl: string): string | undefined {
	if (contentUrl.startsWith('data:image/')) {
		const mime = contentUrl.slice('data:'.length).split(/[;,]/, 1)[0];
		return mime || undefined;
	}
	let url: URL | undefined;
	try {
		url = new URL(contentUrl);
	} catch {
		return formatFromPath(contentUrl);
	}
	const fromPath = formatFromPath(url.pathname);
	if (fromPath) return fromPath;
	for (const value of url.searchParams.values()) {
		const fromValue = formatFromPath(value);
		if (fromValue) return fromValue;
	}
	const format = url.searchParams.get('f')?.toLowerCase();
	return format ? ENCODING_FORMAT[format] : undefined;
}

function resolveUrl(src: string, pageUrl: string): string {
	try {
		return new URL(src, pageUrl).href;
	} catch {
		return src;
	}
}

function collectImages(node: Root | ElementContent, pageUrl: string, images: JsonLdImage[]): void {
	if (node.type !== 'element' && node.type !== 'root') return;
	if (node.type === 'element' && node.tagName === 'img') {
		const src = propertyString(node, 'src');
		if (src) {
			const contentUrl = resolveUrl(src, pageUrl);
			const image: JsonLdImage = { '@type': 'ImageObject', contentUrl };
			const caption = propertyString(node, 'alt');
			if (caption) image.caption = caption;
			const format = encodingFormat(contentUrl);
			if (format) image.encodingFormat = format;
			images.push(image);
		}
	}
	if (node.type === 'element' || node.type === 'root') {
		for (const child of node.children) collectImages(child, pageUrl, images);
	}
}

/** Images inside the article `.prose`. The slot is that element. */
export function proseJsonLd(html: string, pageUrl: string): { images?: JsonLdImage[] } {
	const tree = fragmentParser.parse(html) as Root;
	const images: JsonLdImage[] = [];
	collectImages(tree, pageUrl, images);
	return {
		...(images.length ? { images } : {}),
	};
}
