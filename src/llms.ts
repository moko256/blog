export type LlmsPage = {
	title: string;
	/** Relative to `Base URL`, or to the `llms.txt` URL when that line is absent. */
	href: string;
	description?: string;
	pubDate?: Date;
};

/**
 * `llms.txt` v2.1 order is H1, blockquote summary, optional Base URL, then
 * other blocks, then H2 file lists. The blurb is also a paragraph because
 * the page asks for one. File-list items are `[name](url)`; description and
 * `yyyy-MM-dd` are nested under the link.
 */
export function renderLlmsTxt(input: {
	title: string;
	description: string;
	baseUrl: string;
	pages: LlmsPage[];
}): string {
	const baseUrl = input.baseUrl.endsWith('/') ? input.baseUrl : `${input.baseUrl}/`;
	const lines = [
		`# ${oneLine(input.title)}`,
		'',
		blockquote(input.description),
		'',
		`Base URL: ${baseUrl}`,
		'',
		oneLine(input.description),
		'',
		'## ページ',
		'',
	];
	for (const page of input.pages) {
		lines.push(`- [${escapeLinkText(page.title)}](${escapeDestination(page.href)})`);
		if (page.description && oneLine(page.description)) {
			lines.push(`  - ${oneLine(page.description)}`);
		}
		if (page.pubDate) lines.push(`  - ${formatIsoDate(page.pubDate)}`);
	}
	lines.push('');
	return lines.join('\n');
}

/** Public href for a page. Markdown sources keep their real extension. */
export function markdownPublicHref(id: string, filePath: string | undefined): string {
	const ext = sourceExtension(filePath);
	return ext ? `${id}${ext}` : `${id}/`;
}

export function sourceExtension(filePath: string | undefined): '.md' | '.mdx' | null {
	if (!filePath) return null;
	if (filePath.endsWith('.mdx')) return '.mdx';
	if (filePath.endsWith('.md')) return '.md';
	return null;
}

/** Same calendar date as `<time>` in `FormattedDate.astro` (UTC). */
export function formatIsoDate(date: Date): string {
	return date.toISOString().slice(0, 10);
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
