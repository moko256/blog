/** Root-relative URL under the configured `base`. */
export function withBase(path = ""): string {
	const base = import.meta.env.BASE_URL.replace(/\/$/, "");
	const clean = path.replace(/^\//, "");
	return clean ? `${base}/${clean}` : `${base}/`;
}

/** Absolute URL for a path under `base`, using the configured site origin. */
export function absoluteUrl(origin: string | URL, path = ""): string {
	return new URL(withBase(path), origin).href;
}
