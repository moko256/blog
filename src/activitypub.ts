import { SITE_AUTHOR } from './consts';

/**
 * ActivityPub Note for one blog post.
 * The actor is the site name and nothing else about a person.
 * `content` is the announcement text, not the article body.
 */

const ACTIVITYSTREAMS = 'https://www.w3.org/ns/activitystreams';
const PUBLIC = `${ACTIVITYSTREAMS}#Public`;

export interface ActivityPubActor {
	type: 'Person';
	name: string;
}

export interface ActivityPubNote {
	'@context': typeof ACTIVITYSTREAMS;
	id: string;
	type: 'Note';
	attributedTo: ActivityPubActor;
	content: string;
	published: string;
	updated?: string;
	url: string;
	to: [typeof PUBLIC];
}

/** Path of the ActivityPub document, relative to `base`. */
export function activityPubPath(id: string): string {
	return `${id}.jsonld`;
}

/** 『title』 and the fixed second line. Nothing else. */
export function noteContent(title: string): string {
	return `『${title}』\n投稿しました！`;
}

function actor(): ActivityPubActor {
	return { type: 'Person', name: SITE_AUTHOR };
}

function isoDateTime(date: Date): string {
	return date.toISOString();
}

export function activityPubNote(input: {
	id: string;
	url: string;
	title: string;
	published: Date;
	updated?: Date;
}): ActivityPubNote {
	return {
		'@context': ACTIVITYSTREAMS,
		id: input.id,
		type: 'Note',
		attributedTo: actor(),
		content: noteContent(input.title),
		published: isoDateTime(input.published),
		...(input.updated ? { updated: isoDateTime(input.updated) } : {}),
		url: input.url,
		to: [PUBLIC],
	};
}

export function serializeActivityPub(note: ActivityPubNote): string {
	return `${JSON.stringify(note, null, '\t')}\n`;
}
