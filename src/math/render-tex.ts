import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { toHtml } from 'hast-util-to-html';
import rehypeParse from 'rehype-parse';
import { unified } from 'unified';
import type { Root } from 'hast';
import { applyPlugins, instantiatePlugins } from '../../script/postprocess/plugins.ts';
import { mathAccessibility } from './accessibility.ts';
import { selectableMathText } from './selectable-text.ts';
import { unwrapMathjax } from './unwrap-mathjax.ts';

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
		document?: {
			webworker?: {
				worker?: {
					worker?: { ref?: () => void; unref?: () => void };
				};
			};
		};
	};
}

interface MathJaxGlobal {
	loader?: Record<string, unknown>;
	options?: Record<string, unknown>;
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
		load: ['input/tex', 'output/svg', 'a11y/semantic-enrich', 'a11y/speech'],
		require: loadMathJaxFile,
	};
	config.options = {
		enableEnrichment: true,
		enableSpeech: true,
		enableBraille: true,
		sre: {
			domain: 'clearspeak',
			style: 'default',
			locale: 'en',
		},
	};
	config.tex = {
		formatError(_jax: unknown, err: unknown) {
			throw err;
		},
	};
	config.svg = {
		// Glyph ids stay `MJX-<equation>-<glyph>`. The HTML postprocess shares
		// identical glyphs and then runs SVGO.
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

const fragmentParser = unified().use(rehypeParse, { fragment: true });

// Accessibility reads speech off `mjx-container` before that wrapper is removed.
const formulaPlugins = instantiatePlugins([mathAccessibility, selectableMathText, unwrapMathjax]);

/**
 * The speech worker has to stay referenced while a formula waits on it, and
 * unreferenced afterwards so the build can exit.
 */
function setSpeechWorkerHeld(mathjax: MathJaxInstance, held: boolean): void {
	const thread = mathjax.startup.document?.webworker?.worker?.worker;
	if (!thread) return;
	if (held) thread.ref?.();
	else thread.unref?.();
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

async function renderTexNow(tex: string, display: boolean): Promise<string> {
	const mathjax = await startMathJax();
	setSpeechWorkerHeld(mathjax, true);
	try {
		const node = await mathjax.tex2svgPromise(tex, { display });
		const tree = fragmentParser.parse(mathjax.startup.adaptor.outerHTML(node)) as Root;
		const file = { path: 'math.svg', cwd: '', data: { tex } };
		await applyPlugins(tree, file, formulaPlugins);
		return toHtml(tree);
	} catch (error) {
		throw new Error(`Failed to render TeX: ${errorText(error)}\n${tex}`);
	} finally {
		setSpeechWorkerHeld(mathjax, false);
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
