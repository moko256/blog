import { defineMdastPlugin, type MdastContent } from 'satteri';

const TITLES = {
	note: 'Note',
	tip: 'Tip',
	important: 'Important',
	warning: 'Warning',
	caution: 'Caution',
} as const;

type AlertKind = keyof typeof TITLES;

/**
 * The marker must be the whole first line of the blockquote, as on GitHub.
 * Trailing spaces are allowed. Text on the same line (`[!NOTE] hello`) is not an alert.
 */
const MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i;

function isAlertKind(value: string): value is AlertKind {
	return Object.hasOwn(TITLES, value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function classNames(value: unknown): string[] {
	if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === 'string');
}

function alertTitle(kind: AlertKind): MdastContent {
	return {
		type: 'paragraph',
		data: { hProperties: { className: ['gfm-alert-title'] } },
		children: [{ type: 'text', value: TITLES[kind] }],
	};
}

/**
 * GFM Alerts for Sätteri. A blockquote that opens with `[!NOTE]`, `[!TIP]`,
 * `[!IMPORTANT]`, `[!WARNING]`, or `[!CAUTION]` is rendered as
 * `<blockquote class="gfm-alert-note">` (and the matching kind). The marker
 * line becomes a title paragraph with `gfm-alert-title`.
 */
export function gfmAlerts() {
	return defineMdastPlugin({
		name: 'gfm-alerts',
		blockquote(node, ctx) {
			const first = node.children[0];
			if (first?.type !== 'paragraph') return;

			const lead = first.children[0];
			if (lead?.type !== 'text') return;

			const match = MARKER.exec(lead.value);
			if (!match) return;

			const kind = match[1].toLowerCase();
			if (!isAlertKind(kind)) return;

			const remainder = lead.value.slice(match[0].length);
			const body: MdastContent[] =
				remainder.length > 0
					? [{ type: 'text', value: remainder }, ...first.children.slice(1)]
					: [...first.children.slice(1)];

			while (
				body[0]?.type === 'break' ||
				(body[0]?.type === 'text' && body[0].value.trim() === '')
			) {
				body.shift();
			}

			const blank = body.every((child) => child.type === 'text' && child.value.trim() === '');

			const previous = isRecord(node.data) ? node.data : {};
			const properties = isRecord(previous.hProperties) ? previous.hProperties : {};
			const className = classNames(properties.className);
			const alertClass = `gfm-alert-${kind}`;
			if (!className.includes(alertClass)) className.push(alertClass);

			ctx.setField(node, 'data', {
				...previous,
				hProperties: { ...properties, className },
			});

			const title = alertTitle(kind);
			if (blank) {
				ctx.replaceNode(first, title);
				return;
			}

			ctx.setField(first, 'children', body);
			ctx.prependChild(node, title);
		},
	});
}
