import { transform, transformStyleAttribute, type Visitor } from 'lightningcss';
import { lightningTargets } from '../lightning.ts';

function envIdent(name: { ident: string } | string): string {
	return typeof name === 'string' ? name : name.ident;
}

function collectVisitor(order: string[], seen: Set<string>, envNames: Set<string>): Visitor<never> {
	return {
		EnvironmentVariable(env) {
			envNames.add(envIdent(env.name));
		},
		DashedIdent(ident) {
			if (envNames.has(ident) || seen.has(ident)) return;
			seen.add(ident);
			order.push(ident);
		},
	};
}

function renameVisitor(shortByOriginal: Map<string, string>, envNames: Set<string>): Visitor<never> {
	return {
		DashedIdent(ident) {
			if (envNames.has(ident)) return ident;
			return shortByOriginal.get(ident) ?? ident;
		},
	};
}

function stylesheetOptions(css: string, visitor: Visitor<never>) {
	return {
		filename: 'style.css',
		code: Buffer.from(css),
		minify: true,
		targets: lightningTargets,
		visitor,
	};
}

/**
 * Record custom properties in `css` in first-seen order. `env()` names are
 * collected into `envNames` and left out of `order`.
 */
export function collectStylesheetVariables(
	css: string,
	order: string[],
	seen: Set<string>,
	envNames: Set<string>,
): void {
	if (!css) return;
	transform(stylesheetOptions(css, collectVisitor(order, seen, envNames)));
}

export function collectAttributeVariables(
	css: string,
	order: string[],
	seen: Set<string>,
	envNames: Set<string>,
): void {
	if (!css) return;
	transformStyleAttribute({
		filename: 'style.css',
		code: Buffer.from(css),
		minify: true,
		targets: lightningTargets,
		visitor: collectVisitor(order, seen, envNames),
	});
}

/**
 * Rewrite custom properties in one stylesheet. `env()` names stay as they are.
 * Minify and targets match the earlier LightningCSS pass so this rewrite sees
 * the CSS that will be written out.
 */
export function renameStylesheetVariables(
	css: string,
	shortByOriginal: Map<string, string>,
	envNames: Set<string>,
): string {
	if (!css) return css;
	const { code } = transform(stylesheetOptions(css, renameVisitor(shortByOriginal, envNames)));
	return Buffer.from(code).toString();
}

export function renameAttributeVariables(
	css: string,
	shortByOriginal: Map<string, string>,
	envNames: Set<string>,
): string {
	if (!css) return css;
	const { code } = transformStyleAttribute({
		filename: 'style.css',
		code: Buffer.from(css),
		minify: true,
		targets: lightningTargets,
		visitor: renameVisitor(shortByOriginal, envNames),
	});
	return Buffer.from(code).toString();
}
