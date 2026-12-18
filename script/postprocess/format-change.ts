/**
 * @param before Byte length before the change.
 * @param after Byte length after the change.
 */
export function formatChange(before: number, after: number): string {
	const delta = after - before;
	const percent = before === 0 ? 0 : (100 * delta) / before;
	const sign = delta < 0 ? '' : '+';
	return `${String(before).padStart(7)} -> ${String(after).padStart(7)}  ${sign}${delta} (${sign}${percent.toFixed(2)}%)`;
}
