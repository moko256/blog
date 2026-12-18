import assert from 'node:assert/strict';
import { test } from 'vitest';
import { activityPubNote, activityPubPath, noteContent, serializeActivityPub } from './activitypub.ts';
import { SITE_AUTHOR } from './consts.ts';

const blogRoot = 'https://moko256.github.io/blog/';
const init = {
	id: `${blogRoot}261212-1-init.jsonld`,
	url: `${blogRoot}261212-1-init/`,
	title: 'ブログを作りました',
	published: new Date('2026-12-12'),
};

test('activitypub document path is the post id plus .jsonld', () => {
	assert.equal(activityPubPath('261212-1-init'), '261212-1-init.jsonld');
	assert.equal(activityPubPath('dev/04-preview'), 'dev/04-preview.jsonld');
});

test('note content is the title in corner brackets and the fixed line', () => {
	assert.equal(noteContent('ブログを作りました'), '『ブログを作りました』\n投稿しました！');
	assert.equal(
		noteContent('【Stormworks】速度型PI-D'),
		'『【Stormworks】速度型PI-D』\n投稿しました！',
	);
	assert.equal(SITE_AUTHOR, 'moko256');
});

test('a post is a public Note attributed only by the site author name', () => {
	const note = activityPubNote(init);
	assert.deepEqual(note, {
		'@context': 'https://www.w3.org/ns/activitystreams',
		id: init.id,
		type: 'Note',
		attributedTo: { type: 'Person', name: 'moko256' },
		content: '『ブログを作りました』\n投稿しました！',
		published: '2026-12-12T00:00:00.000Z',
		url: init.url,
		to: ['https://www.w3.org/ns/activitystreams#Public'],
	});
	assert.equal(note.content.includes('アドベントカレンダー'), false);
	assert.equal(Object.hasOwn(note, 'updated'), false);
});

test('updated is the post updated date and the actor stays name-only', () => {
	const note = activityPubNote({
		...init,
		title: 'Markdown Style Guide',
		updated: new Date('2026-12-12T00:00:00.000Z'),
	});
	assert.equal(note.content, '『Markdown Style Guide』\n投稿しました！');
	assert.equal(note.updated, '2026-12-12T00:00:00.000Z');
	assert.deepEqual(note.attributedTo, { type: 'Person', name: SITE_AUTHOR });

	const absent = [
		'email',
		'summary',
		'icon',
		'image',
		'preferredUsername',
		'inbox',
		'outbox',
		'followers',
		'following',
		'publicKey',
		'alsoKnownAs',
		'attachment',
		'url',
		'endpoints',
	];
	for (const key of absent) {
		assert.equal(Object.hasOwn(note.attributedTo, key), false, key);
	}
});

test('serialized activitypub json keeps the note content', () => {
	const json = serializeActivityPub(activityPubNote({ ...init, title: 'a </script> & <b>' }));
	assert.equal(json.endsWith('\n'), true);
	const note = JSON.parse(json);
	assert.equal(note.content, '『a </script> & <b>』\n投稿しました！');
	assert.equal(note.attributedTo.name, 'moko256');
});
