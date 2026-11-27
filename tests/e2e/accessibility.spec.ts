import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const routes = [
  { path: '/#/', name: '首页' },
  { path: '/#/scenarios', name: '情景库' },
  { path: '/#/practice/S01?new=1', name: '训练页' },
  { path: '/#/review', name: '学习页空态' },
  { path: '/#/action-card', name: '安全行动卡' },
  { path: '/#/help', name: '真实求助' },
  { path: '/#/settings', name: '设置' },
];

for (const route of routes) {
  test(`axe WCAG 2 A/AA scan: ${route.name}`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: '银龄守护首页' })).toBeVisible();
    await page.goto(route.path);
    await expect(page.locator('h1')).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}
