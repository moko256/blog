import assert from 'node:assert/strict';
import { test } from 'vitest';
import { SITE_AUTHOR, SITE_DESCRIPTION, SITE_LANG, SITE_TITLE } from './consts.ts';
import { indexJsonLd, postJsonLd, proseJsonLd } from './json-ld.ts';

const blogRoot = 'https://moko256.github.io/blog/';
const init = {
	id: '261212-1-init',
	title: 'ブログを作りました',
	description: 'Astroでブログを作ることにした',
	pubDate: new Date('2026-12-12'),
};
const pid = {
	id: '261213-1-pi-d',
	title: '速度型PI-D',
	description: '速度型 + 微分先行型PID制御をStormworksに導入してみる',
	pubDate: new Date('2026-12-13'),
};

function find(doc, type) {
	return doc['@graph'].find((node) => node['@type'] === type);
}

function walk(value, visit) {
	if (Array.isArray(value)) {
		for (const item of value) walk(item, visit);
		return;
	}
	if (!value || typeof value !== 'object') return;
	visit(value);
	for (const child of Object.values(value)) walk(child, visit);
}

function assertAuthor(node) {
	assert.deepEqual(node, { '@type': 'Person', name: 'moko256' });
}

test('author is the site constant and nothing else about a person', () => {
	assert.equal(SITE_AUTHOR, 'moko256');
	const doc = indexJsonLd({ blogRoot, canonical: blogRoot, posts: [init, pid] });
	const people = [];
	walk(doc, (node) => {
		if (node['@type'] === 'Person') people.push(node);
	});
	assert.ok(people.length > 0);
	for (const person of people) assertAuthor(person);
	const keys = new Set();
	walk(doc, (node) => {
		for (const key of Object.keys(node)) keys.add(key);
	});
	for (const absent of ['publisher', 'creator', 'copyrightHolder', 'email', 'sameAs', 'jobTitle']) {
		assert.equal(keys.has(absent), false, absent);
	}
});

test('index page describes the blog, the page, and the descending list', () => {
	const canonical = blogRoot;
	const doc = indexJsonLd({ blogRoot, canonical, posts: [init, pid] });
	assert.equal(doc['@context'], 'https://schema.org');

	const page = find(doc, 'CollectionPage');
	const blog = find(doc, 'Blog');
	const list = find(doc, 'ItemList');
	const website = find(doc, 'WebSite');

	assert.equal(page['@id'], canonical);
	assert.equal(page.name, SITE_TITLE);
	assert.equal(page.description, SITE_DESCRIPTION);
	assert.equal(page.url, canonical);
	assert.equal(page.inLanguage, SITE_LANG);
	assert.deepEqual(page.isPartOf, { '@id': website['@id'] });
	assert.deepEqual(page.mainEntity, { '@id': blog['@id'] });

	assert.equal(blog['@id'], `${blogRoot}#blog`);
	assert.equal(blog.name, SITE_TITLE);
	assert.equal(blog.description, SITE_DESCRIPTION);
	assert.equal(blog.url, blogRoot);
	assert.equal(blog.inLanguage, 'ja');
	assertAuthor(blog.author);
	assert.deepEqual(blog.isPartOf, { '@id': `${blogRoot}#website` });
	assert.deepEqual(blog.blogPost, [
		{ '@id': `${blogRoot}261213-1-pi-d/#blogposting` },
		{ '@id': `${blogRoot}261212-1-init/#blogposting` },
	]);

	assert.equal(website['@id'], `${blogRoot}#website`);
	assert.equal(website.name, SITE_TITLE);
	assert.equal(website.url, blogRoot);
	assert.equal(website.inLanguage, 'ja');
	assert.equal(website.author, undefined);

	assert.equal(list.itemListOrder, 'https://schema.org/ItemListOrderDescending');
	assert.equal(list.numberOfItems, 2);
	assert.equal(list.url, canonical);
	assert.deepEqual(
		list.itemListElement.map((item) => item.position),
		[1, 2],
	);
	assert.equal(list.itemListElement[0].name, pid.title);
	assert.deepEqual(list.itemListElement[0].item, {
		'@type': 'BlogPosting',
		'@id': `${blogRoot}261213-1-pi-d/#blogposting`,
		url: `${blogRoot}261213-1-pi-d/`,
		name: pid.title,
		description: pid.description,
		datePublished: '2026-12-13T00:00:00.000Z',
		author: { '@type': 'Person', name: SITE_AUTHOR },
	});
	assert.equal(list.itemListElement[1].item.datePublished, '2026-12-12T00:00:00.000Z');
	assert.equal(JSON.stringify(doc).includes('dateModified'), false);
});

test('article page matches the posting fields this site can fill', () => {
	const canonical = `${blogRoot}261212-1-init/`;
	const doc = postJsonLd({
		blogRoot,
		canonical,
		pageTitle: `${init.title} - ${SITE_TITLE}`,
		post: init,
		posts: [pid, init],
	});
	const posting = find(doc, 'BlogPosting');
	const page = find(doc, 'ItemPage');
	const blog = find(doc, 'Blog');

	assert.deepEqual(posting, {
		'@type': 'BlogPosting',
		'@id': `${canonical}#blogposting`,
		headline: init.title,
		datePublished: '2026-12-12T00:00:00.000Z',
		author: { '@type': 'Person', name: 'moko256' },
	});
	assert.equal(page['@id'], canonical);
	assert.equal(page.name, `${init.title} - ${SITE_TITLE}`);
	assert.equal(page.description, init.description);
	assert.equal(page.url, canonical);
	assert.equal(page.inLanguage, 'ja');
	assert.deepEqual(page.mainEntity, { '@id': posting['@id'] });
	assert.equal('dateModified' in posting, false);
	assert.equal('image' in posting, false);
	assert.deepEqual(blog.blogPost, [
		{ '@id': `${blogRoot}261213-1-pi-d/#blogposting` },
		{ '@id': `${canonical}#blogposting` },
	]);
});

test('dateModified is the updated date and is omitted when the post has none', () => {
	const updated = { ...init, updatedDate: new Date('2026-12-15T00:00:00.000Z') };
	const doc = postJsonLd({
		blogRoot,
		canonical: `${blogRoot}${init.id}/`,
		pageTitle: init.title,
		post: updated,
		posts: [updated],
	});
	assert.equal(find(doc, 'BlogPosting').dateModified, '2026-12-15T00:00:00.000Z');

	const unpublished = postJsonLd({
		blogRoot,
		canonical: `${blogRoot}${init.id}/`,
		pageTitle: init.title,
		post: init,
		posts: [init],
	});
	assert.equal(Object.hasOwn(find(unpublished, 'BlogPosting'), 'dateModified'), false);
});

test('prose images become ImageObject', () => {
	const pageUrl = `${blogRoot}261213-1-pi-d/`;
	const prose = proseJsonLd(
		'<p>前文</p><img src="/blog/_astro/car.webp" alt="雪景色"><p>式<span class="math"><svg><title>r(t)</title><text class="math-source">r(t)</text></svg></span>です</p><script>secret()</script>',
		pageUrl,
	);
	assert.deepEqual(prose.images, [
		{
			'@type': 'ImageObject',
			contentUrl: `${blogRoot}_astro/car.webp`,
			caption: '雪景色',
			encodingFormat: 'image/webp',
		},
	]);

	const doc = postJsonLd({
		blogRoot,
		canonical: pageUrl,
		pageTitle: pid.title,
		post: { ...pid, ...prose },
		posts: [pid],
	});
	const posting = find(doc, 'BlogPosting');
	assert.deepEqual(posting.image, prose.images[0]);
	assert.equal(JSON.stringify(posting).includes('secret'), false);
});

test('several images stay a list and a blank alt adds no caption', () => {
	const prose = proseJsonLd(
		'<img src="shot.jpg" alt=""><img src="https://cdn.example/a.jpeg" alt="二枚目">',
		`${blogRoot}261213-1-pi-d/`,
	);
	assert.deepEqual(prose.images, [
		{
			'@type': 'ImageObject',
			contentUrl: `${blogRoot}261213-1-pi-d/shot.jpg`,
			encodingFormat: 'image/jpeg',
		},
		{
			'@type': 'ImageObject',
			contentUrl: 'https://cdn.example/a.jpeg',
			caption: '二枚目',
			encodingFormat: 'image/jpeg',
		},
	]);
	const doc = postJsonLd({
		blogRoot,
		canonical: `${blogRoot}261213-1-pi-d/`,
		pageTitle: pid.title,
		post: { ...pid, ...prose },
		posts: [pid],
	});
	assert.deepEqual(find(doc, 'BlogPosting').image, prose.images);

	const devImage = proseJsonLd(
		'<img src="/blog/_image?href=%2Fphotos%2Fcar.jpg.webp&amp;f=webp" alt="雪">',
		`${blogRoot}261213-1-pi-d/`,
	);
	assert.equal(devImage.images[0].encodingFormat, 'image/webp');
	assert.equal(devImage.images[0].caption, '雪');
});

const ISO_DATETIME_WITH_TIMEZONE =
	/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:Z|[+-]\d{2}:\d{2})$/;

test('datePublished and dateModified are ISO 8601 datetimes with a timezone', () => {
	const updated = { ...init, updatedDate: new Date('2026-12-15T00:00:00.000Z') };
	const article = postJsonLd({
		blogRoot,
		canonical: `${blogRoot}${init.id}/`,
		pageTitle: init.title,
		post: updated,
		posts: [updated, pid],
	});
	const posting = find(article, 'BlogPosting');
	assert.match(posting.datePublished, ISO_DATETIME_WITH_TIMEZONE);
	assert.match(posting.dateModified, ISO_DATETIME_WITH_TIMEZONE);
	assert.equal(posting.datePublished, updated.pubDate.toISOString());
	assert.equal(posting.dateModified, updated.updatedDate.toISOString());

	const index = indexJsonLd({ blogRoot, canonical: blogRoot, posts: [init, pid] });
	for (const item of find(index, 'ItemList').itemListElement) {
		assert.match(item.item.datePublished, ISO_DATETIME_WITH_TIMEZONE);
	}
});

test('article posting keeps only the trimmed fields', () => {
	const prose = proseJsonLd('<img src="/blog/_astro/car.webp" alt="雪景色">', `${blogRoot}261213-1-pi-d/`);
	const doc = postJsonLd({
		blogRoot,
		canonical: `${blogRoot}261213-1-pi-d/`,
		pageTitle: pid.title,
		post: { ...pid, updatedDate: new Date('2026-12-15T00:00:00.000Z'), ...prose },
		posts: [pid],
	});
	assert.deepEqual(Object.keys(find(doc, 'BlogPosting')).sort(), [
		'@id',
		'@type',
		'author',
		'dateModified',
		'datePublished',
		'headline',
		'image',
	]);
});
