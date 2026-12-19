import browserslist from 'browserslist';
import { browserslistToTargets, transform, type Targets } from 'lightningcss';

/** Browserslist query used as LightningCSS targets after PurgeCSS. */
export const lightningBrowserslistQuery = 'baseline widely available';

/** Targets resolved once from {@link lightningBrowserslistQuery}. */
export const lightningTargets: Targets = browserslistToTargets(browserslist(lightningBrowserslistQuery));

/**
 * Minify and transpile one CSS string with LightningCSS.
 * Call this on PurgeCSS output before writing it back.
 */
export function transformCss(css: string): string {
	if (!css) return css;
	const { code } = transform({
		filename: 'style.css',
		code: Buffer.from(css),
		minify: true,
		targets: lightningTargets,
	});
	return Buffer.from(code).toString();
}
