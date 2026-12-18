export type LlmsLink = {
	title: string;
	href: string;
	note?: string;
};

/** Usual blog `llms.txt`: H1, summary blockquote, then H2 file lists. */
export function renderLlmsTxt(input: {
	title: string;
	description: string;
	posts: LlmsLink[];
	pages: LlmsLink[];
}): string {
	const lines = [`# ${oneLine(input.title)}`, '', blockquote(input.description), ''];
	appendSection(lines, '記事', input.posts);
	appendSection(lines, 'ページ', input.pages);
	return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

/** Posts with a Markdown or MDX source are published at `{id}.md`. */
export function markdownPublicHref(id: string, filePath: string | undefined): string {
	return sourceExtension(filePath) ? `${id}.md` : `${id}/`;
}

export function sourceExtension(filePath: string | undefined): '.md' | '.mdx' | null {
	if (!filePath) return null;
	if (filePath.endsWith('.mdx')) return '.mdx';
	if (filePath.endsWith('.md')) return '.md';
	return null;
}

function appendSection(lines: string[], heading: string, links: LlmsLink[]) {
	if (links.length === 0) return;
	lines.push(`## ${heading}`, '');
	for (const link of links) {
		const note = link.note ? oneLine(link.note) : '';
		const item = `- [${escapeLinkText(link.title)}](${escapeDestination(link.href)})`;
		lines.push(note ? `${item}: ${note}` : item);
	}
	lines.push('');
}

function oneLine(text: string): string {
	return text.replace(/\s+/g, ' ').trim();
}

function blockquote(text: string): string {
	const lines = text.split(/\r?\n/);
	if (lines.length === 0) return '>';
	return lines.map((line) => `> ${line}`.trimEnd()).join('\n');
}

function escapeLinkText(text: string): string {
	return oneLine(text).replaceAll('\\', '\\\\').replaceAll('[', '\\[').replaceAll(']', '\\]');
}

function escapeDestination(href: string): string {
	return href.replaceAll(' ', '%20').replaceAll('(', '%28').replaceAll(')', '%29');
}
