import { scopeName } from '../shorten-class-names/names.ts';

/**
 * Custom properties must be dashed idents. Reuse the class-name alphabet and
 * reserved-word skips, then prefix `--`. Names in `taken` are left unused so a
 * generated ident cannot collide with an `env()` variable that stays in place.
 */
export function variableName(ordinal: number, taken: ReadonlySet<string> = new Set()): string {
	let index = 0;
	let seen = 0;
	for (;;) {
		const name = `--${scopeName(index)}`;
		index += 1;
		if (taken.has(name)) continue;
		if (seen === ordinal) return name;
		seen += 1;
	}
}
