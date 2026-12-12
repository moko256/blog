import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const projectRequire = createRequire(path.join(process.cwd(), 'package.json'));
const mathjaxRequire = createRequire(projectRequire.resolve('mathjax'));

type MathJaxNode = object;

interface MathJaxInstance {
	init: () => Promise<unknown>;
	tex2svgPromise: (tex: string, options?: { display?: boolean }) => Promise<MathJaxNode>;
	startup: {
		adaptor: {
			outerHTML: (node: MathJaxNode) => string;
		};
	};
}

interface MathJaxGlobal {
	loader?: Record<string, unknown>;
	tex?: Record<string, unknown>;
	svg?: Record<string, unknown>;
	startup?: unknown;
}

const namedEntities: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: '\u00a0',
};

/**
 * MathJax 4.1.3 passes absolute Windows paths to `import()` without a `file://` scheme.
 * https://github.com/mathjax/MathJax/issues/3623
 * pnpm also hides the font package from the project root, so resolve files
 * through the `mathjax` package itself.
 */
function loadMathJaxFile(file: string): Promise<unknown> {
	if (file.startsWith('node:') || file.includes('://')) return import(/* @vite-ignore */ file);
	const resolved = path.isAbsolute(file) ? file : mathjaxRequire.resolve(file);
	return import(/* @vite-ignore */ pathToFileURL(resolved).href);
}

function mathjaxConfig(): MathJaxGlobal {
	const scope = globalThis as typeof globalThis & { MathJax?: MathJaxGlobal };
	scope.MathJax ??= {};
	return scope.MathJax;
}

function configureMathJax(): void {
	const config = mathjaxConfig();
	if (config.startup) return;

	config.loader = {
		load: ['input/tex', 'output/svg'],
		require: loadMathJaxFile,
	};
	config.tex = {
		formatError(_jax: unknown, err: unknown) {
			throw err;
		},
	};
	config.svg = {
		fontCache: 'local',
		linebreaks: { inline: false },
	};
}

let starting: Promise<MathJaxInstance> | undefined;

function startMathJax(): Promise<MathJaxInstance> {
	if (!starting) {
		configureMathJax();
		starting = import('mathjax')
			.then(async (mod: { default: MathJaxInstance }) => {
				const mathjax = mod.default;
				await mathjax.init();
				if (typeof mathjax.tex2svgPromise !== 'function') {
					throw new Error('MathJax failed to start');
				}
				return mathjax;
			})
			.catch((error: unknown) => {
				starting = undefined;
				throw error;
			});
	}
	return starting;
}

function errorText(error: unknown): string {
	if (error instanceof Error) return error.message;
	if (typeof error === 'object' && error !== null && 'message' in error) {
		const message = error.message;
		const id = 'id' in error && typeof error.id === 'string' ? error.id : undefined;
		if (typeof message === 'string') return id ? `${message} (${id})` : message;
	}
	return String(error);
}

function escapeXml(value: string): string {
	return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function addTitle(html: string, tex: string): string {
	if (html.includes('<title')) return html;
	return html.replace(
		/(<svg\b[^>]*>)/,
		(_match, open: string) => `${open}<title>${escapeXml(tex)}</title>`,
	);
}

let pending: Promise<void> = Promise.resolve();

/** Turn a rendered Astro slot into TeX. JSX escapes `<` and may wrap paragraphs. */
export function texFromHtml(html: string): string {
	const withoutTags = html
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/p>\s*<p\b[^>]*>/gi, '\n\n')
		.replace(/<[^>]*>/g, '');
	const decoded = withoutTags.replace(
		/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/g,
		(entity, body: string) => {
			if (!body.startsWith('#')) return namedEntities[body] ?? entity;
			const codePoint =
				body[1] === 'x' || body[1] === 'X'
					? Number.parseInt(body.slice(2), 16)
					: Number.parseInt(body.slice(1), 10);
			return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
				? String.fromCodePoint(codePoint)
				: entity;
		},
	);
	return decoded.trim();
}

/**
 * Shrink a MathJax SVG. `cleanupIds` minifies ids per file, so prefix them with
 * MathJax's own equation number. Those ids are referenced across the HTML page.
 */
export async function compressMathSvg(html: string): Promise<string> {
	const { optimize } = await import('svgo');
	return html.replace(/<svg\b[\s\S]*?<\/svg>/g, (svg) => {
		const prefix = svg.match(/\bid="(MJX-\d+)/)?.[1] ?? 'mjx';
		const result = optimize(svg, {
			plugins: [
				{
					name: 'preset-default',
					params: {
						overrides: {
							removeUnknownsAndDefaults: {
								keepRoleAttr: true,
								keepDataAttrs: false,
							},
						},
					},
				},
				{
					name: 'prefixIds',
					params: { prefix, delim: '' },
				},
				{
					name: 'addAttributesToSVGElement',
					params: { attributes: [{ focusable: 'false' }] },
				},
			],
		});
		return result.data;
	});
}

async function renderTexNow(tex: string, display: boolean): Promise<string> {
	const mathjax = await startMathJax();
	try {
		const node = await mathjax.tex2svgPromise(tex, { display });
		const html = addTitle(mathjax.startup.adaptor.outerHTML(node), tex);
		if (import.meta.env?.PROD) return compressMathSvg(html);
		return html;
	} catch (error) {
		throw new Error(`Failed to render TeX: ${errorText(error)}\n${tex}`);
	}
}

/** Typeset TeX to a self-contained MathJax SVG. Calls are serialized so glyph ids stay unique. */
export function renderTex(tex: string, display: boolean): Promise<string> {
	const result = pending.then(() => renderTexNow(tex, display));
	pending = result.then(
		() => undefined,
		() => undefined,
	);
	return result;
}
