import { expect, test } from '@playwright/test';
import { assertBuildIdentity } from '../shared/build-identity';

test('extracted static package loads referenced assets and completes a real local path', async ({ page, request }) => {
  await assertBuildIdentity(request);
  const failed: string[] = [];
  page.on('requestfailed', (request) => failed.push(request.url()));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '今天，练一练防骗本领' })).toBeVisible();
  await page.getByRole('button', { name: '开始安全练习' }).click();
  await expect(page.getByText('模拟演练 · 不会联系任何人')).toBeVisible();
  await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.locator('.simulator-step').click();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).click();
  await page.getByRole('button', { name: '结束联系，自己查找官方渠道' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.locator('.simulator-step').first().click();
  await page.locator('.simulator-step').nth(1).click();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).click();
  await expect(page.getByRole('heading', { name: '这次练习完成了' })).toBeVisible();
  await page.goto('/#/help');
  await expect(page.getByText('以下是真实求助信息，不是演练')).toBeVisible();
  expect(failed).toEqual([]);
});
