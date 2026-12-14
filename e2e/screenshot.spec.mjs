import { expect, test } from '@playwright/test';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('takes a screenshot of the home page', async ({ page }) => {
	await page.goto('/blog/');
	await expect(page.getByRole('link', { name: '開発用プレビュー' })).toBeVisible();
	const image = await page.screenshot({
		path: test.info().outputPath('home.png'),
		fullPage: true,
	});
	expect(image.byteLength).toBeGreaterThan(1000);
	expect(Buffer.compare(image.subarray(0, PNG_SIGNATURE.length), PNG_SIGNATURE)).toBe(0);
});
