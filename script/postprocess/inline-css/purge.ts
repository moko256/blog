import { PurgeCSS } from 'purgecss';

/**
 * Pass one CSS string to PurgeCSS. Callers merge stylesheets first; this
 * helper does not read the document or write styles back.
 */
export async function purgeCss(
	css: string,
	html: string,
): Promise<{ css: string; rejected: number }> {
	const [result] = await new PurgeCSS().purge({
		content: [{ raw: html, extension: 'html' }],
		css: [{ raw: css }],
		rejected: true,
	});
	return {
		css: result!.css ?? '',
		rejected: result!.rejected?.length ?? 0,
	};
}
