export type LlmsLink = {
	title: string;
	href: string;
	note?: string;
};

/** Usual blog `llms.txt`: H1, summary blockquote, then an H2 file list of posts. */
export function renderLlmsTxt(input: { title: string; description: string; posts: LlmsLink[] }): string {
	const lines = [`# ${oneLine(input.title)}`, '', blockquote(input.description), ''];
	appendSection(lines, '記事', input.posts);
	return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

/**
 * Link target for one post. Pages whose source is not Markdown or MDX are
 * omitted. HTML is only for a Markdown source we could not turn into `.md`.
 */
export function llmsHref(id: string, filePath: string | undefined, generated: boolean): string | null {
	if (!sourceExtension(filePath)) return null;
	return generated ? `${id}.md` : `${id}/`;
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
