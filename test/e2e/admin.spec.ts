import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectNoSeriousViolations(page: Page) {
	const results = await new AxeBuilder({ page }).analyze();
	const violations = results.violations.filter((violation) =>
		violation.impact === 'serious' || violation.impact === 'critical');
	expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
}

test('admin panel smoke and accessibility', async ({ page }) => {
	await page.goto('/v1/admin');
	await expect(page.getByRole('heading', { name: '管理面板', exact: true })).toBeVisible();
	await expectNoSeriousViolations(page);

	await page.getByLabel('管理员令牌').fill('test-token');
	await page.getByRole('button', { name: '连接', exact: true }).click();
	await expect(page.getByRole('heading', { name: '总览', exact: true })).toBeVisible();
	await expect(page.getByRole('heading', { name: '流量趋势', exact: true })).toBeVisible();
	await expectNoSeriousViolations(page);

	await page.getByRole('link', { name: '流量', exact: true }).click();
	await expect(page.getByRole('heading', { name: '流量', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: '导出 CSV', exact: true })).toBeVisible();
	await expectNoSeriousViolations(page);

	await page.getByRole('link', { name: '版本', exact: true }).click();
	await expect(page.getByRole('heading', { name: '版本', exact: true })).toBeVisible();
	await expectNoSeriousViolations(page);

	await page.getByRole('link', { name: '同步', exact: true }).click();
	await expect(page.getByRole('heading', { name: '同步', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: '立即同步', exact: true })).toBeVisible();
	await expectNoSeriousViolations(page);

	await page.getByRole('button', { name: '退出管理', exact: true }).click();
	await expect(page.getByRole('heading', { name: '管理面板', exact: true })).toBeVisible();
});

test('invalid token stays on login', async ({ page }) => {
	await page.goto('/v1/admin');
	await page.getByLabel('管理员令牌').fill('wrong-token');
	await page.getByRole('button', { name: '连接', exact: true }).click();
	await expect(page.getByText('管理员令牌无效。')).toBeVisible();
	await expect(page.getByRole('heading', { name: '管理面板', exact: true })).toBeVisible();
});

test('mobile navigation opens and closes', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await page.goto('/v1/admin');
	await page.getByLabel('管理员令牌').fill('test-token');
	await page.getByRole('button', { name: '连接', exact: true }).click();
	await expect(page.getByRole('heading', { name: '总览', exact: true })).toBeVisible();

	await page.getByRole('button', { name: '打开导航', exact: true }).click();
	await expect(page.getByRole('dialog', { name: '管理导航' })).toBeVisible();
	await expect(page.getByRole('link', { name: '流量', exact: true })).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: '管理导航' })).toHaveCount(0);
});

test('1024 and 768 layouts do not overflow horizontally', async ({ page }) => {
	for (const width of [1024, 768]) {
		await page.setViewportSize({ width, height: 800 });
		await page.goto('/v1/admin');
		const login = page.getByLabel('管理员令牌');
		if (await login.isVisible()) {
			await login.fill('test-token');
			await page.getByRole('button', { name: '连接', exact: true }).click();
		}
		await expect(page.getByRole('heading', { name: '总览', exact: true })).toBeVisible();
		const overflow = await page.evaluate(() => (
			document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
		));
		expect(overflow, `horizontal overflow at ${width}px`).toBe(false);
	}
});
