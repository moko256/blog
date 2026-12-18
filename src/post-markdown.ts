import type { Root } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkStringify from 'remark-stringify';
import { defineMdastPlugin, markdownToMdast, mdxToMdast, type MdastContent } from 'satteri';
import { unified } from 'unified';

const FRONTMATTER = 'frontmatter';

/**
 * Turn a post's Markdown or MDX source into the `.md` we publish.
 * Satteri parses and edits the mdast. unified only stringifies, because
 * Satteri has no markdown serializer.
 */
export function sourceToMarkdown(source: string, extension: '.md' | '.mdx'): string {
	const parse = extension === '.mdx' ? mdxToMdast : markdownToMdast;
	const tree = parse(source, {
		features: { gfm: true, frontmatter: true, smartPunctuation: false },
		mdastPlugins: [postMarkdownPlugin()],
	});
	const processor = unified();
	if (extension === '.mdx') processor.use(remarkMdx);
	processor.use(remarkGfm);
	processor.use(remarkStringify, { bullet: '-', emphasis: '*', rule: '-' });
	return String(processor.stringify(tree as Root));
}

function postMarkdownPlugin() {
	return defineMdastPlugin({
		name: 'post-markdown',
		yaml(node, ctx) {
			ctx.data[FRONTMATTER] = parseFrontmatter(node.value);
			ctx.removeNode(node);
		},
		mdxjsEsm(node, ctx) {
			if (/^\s*import\b/.test(node.value)) ctx.removeNode(node);
		},
		after(root, ctx) {
			const fields = ctx.data[FRONTMATTER];
			if (!isFieldMap(fields)) return;
			const preamble = preambleNodes(fields);
			if (preamble.length > 0) ctx.prependChild(root, preamble);
		},
	});
}

function preambleNodes(fields: Record<string, string>): MdastContent[] {
	const nodes: MdastContent[] = [];
	const title = fields.title;
	if (title) {
		nodes.push({
			type: 'heading',
			depth: 1,
			children: [{ type: 'text', value: title }],
		});
	}
	if (fields.description) {
		nodes.push({
			type: 'paragraph',
			children: [{ type: 'text', value: fields.description }],
		});
	}
	const dated = datedLine('作成日', fields.pubDate);
	if (dated) nodes.push(dated);
	const updated = datedLine('更新日', fields.updatedDate);
	if (updated) nodes.push(updated);
	for (const [key, value] of Object.entries(fields)) {
		if (key === 'title' || key === 'description' || key === 'pubDate' || key === 'updatedDate') continue;
		if (!value) continue;
		nodes.push({
			type: 'paragraph',
			children: [{ type: 'text', value: `${key}: ${value}` }],
		});
	}
	return nodes;
}

/** Same calendar date as `<time>` in `FormattedDate.astro` (UTC). */
function formatIsoDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function datedLine(label: string, value: string | undefined): MdastContent | undefined {
	if (!value) return undefined;
	return {
		type: 'paragraph',
		children: [{ type: 'text', value: `${label}: ${formatFrontmatterDate(value)}` }],
	};
}

export function parseFrontmatter(raw: string): Record<string, string> {
	const fields: Record<string, string> = {};
	for (const line of raw.split(/\r?\n/)) {
		if (!line.trim() || line.trimStart().startsWith('#')) continue;
		const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(line);
		if (!match) continue;
		fields[match[1]] = unquoteYaml(match[2].trim());
	}
	return fields;
}

export function formatFrontmatterDate(value: string): string {
	const trimmed = value.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
	const time = Date.parse(trimmed);
	if (Number.isNaN(time)) return trimmed;
	return formatIsoDate(new Date(time));
}

function unquoteYaml(value: string): string {
	if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
		return value.slice(1, -1).replace(/''/g, "'");
	}
	if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
		return value
			.slice(1, -1)
			.replace(/\\n/g, '\n')
			.replace(/\\"/g, '"')
			.replace(/\\\\/g, '\\');
	}
	return value;
}

function isFieldMap(value: unknown): value is Record<string, string> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	return Object.values(value).every((item) => typeof item === 'string');
}
