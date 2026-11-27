import { expect, test } from '@playwright/test';
import { SCENARIOS } from '../../src/content/scenarios';
import { followPath, safePath, completeSimulator } from './training';

test('P1 family mode has briefing, discussion, completion summary and isolated statistics', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('checkbox', { name: /家庭陪练模式/ }).check();
  await expect(page.getByText('设置已保存。')).toBeVisible();
  await page.goto('/#/practice/S02?new=1');
  await expect(page.getByRole('heading', { name: '家庭陪练开始前' })).toBeVisible();
  await expect(page.getByText(/不计入独立练习统计/)).toBeVisible();
  await page.getByRole('button', { name: '明白，开始家庭陪练' }).click();
  await page.getByRole('button', { name: '拒绝共享屏幕' }).click();
  await expect(page.getByRole('heading', { name: '家庭讨论要点' })).toBeVisible();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await completeSimulator(page);
  await followPath(page, safePath(SCENARIOS[1]).slice(3));
  await expect(page.getByRole('heading', { name: '家庭陪练小结' })).toBeVisible();
  await expect(page.locator('.summary-list')).toContainText('不计入独立技能证据');
  await expect(page.locator('.summary-list')).not.toContainText('未练习');
  await expect(page.getByRole('heading', { name: '本次实际完成的模拟安全动作' })).toBeVisible();
  await expect(page.getByText('结束模拟共享（模拟）')).toBeVisible();
  await expect(page.getByText('停止共享并寻求官方帮助（模拟）')).toBeVisible();
  await expect(page.getByRole('link', { name: /再练：验证码不能给陌生人/ })).toHaveAttribute('href', /S01\?new=1/);
  await expect(page.getByText(/当前为家庭陪练模式。如需独立验证/)).toBeVisible();
  const mode = await page.evaluate(async () => {
    const request = indexedDB.open('silverguard');
    const db = await new Promise<IDBDatabase>((resolve) => { request.onsuccess = () => resolve(request.result); });
    const query = db.transaction('attempts').objectStore('attempts').getAll();
    const records = await new Promise<{ mode: string }[]>((resolve) => { query.onsuccess = () => resolve(query.result); });
    db.close();
    return records[0]?.mode;
  });
  expect(mode).toBe('family');
  await page.goto('/#/review');
  await expect(page.getByRole('heading', { name: '下一步陪练什么' })).toBeVisible();
  await expect(page.locator('.record-summary > div').first().locator('strong')).toHaveText('0');
  await expect(page.getByText(/已完成 1 次家庭陪练/)).toBeVisible();
  await expect(page.getByText('未练习').first()).toBeVisible();
  await page.goto('/#/settings');
  await page.getByRole('checkbox', { name: /家庭陪练模式/ }).uncheck();
  await expect(page.getByText('设置已保存。')).toBeVisible();
  await page.goto('/#/');
  await page.getByRole('button', { name: '开始安全练习' }).click();
  await expect(page.getByRole('heading', { name: '验证码不能给陌生人' })).toBeVisible();
  await expect(page.getByText('模拟演练 · 不会联系任何人')).toBeVisible();
});

test('P1 family home uses family recommendation and places real help beside the start action', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 860 });
  await page.goto('/#/settings');
  await page.getByRole('button', { name: /最大/ }).click();
  await page.getByRole('checkbox', { name: /家庭陪练模式/ }).check();
  await expect(page.getByText('设置已保存。')).toBeVisible();
  await page.goto('/#/');
  const start = page.getByRole('button', { name: '开始家庭陪练' });
  const help = page.getByRole('link', { name: '查看官方求助说明' });
  const reason = page.locator('.hero-copy > .helper-text');
  const speech = page.locator('.hero-side');
  const privacy = page.locator('.privacy-note');
  await expect(start).toBeVisible();
  await expect(help).toBeVisible();
  await expect(reason).toContainText('家庭陪练从“验证码不能给陌生人”开始');
  const [startBox, helpBox, reasonBox, speechBox, privacyBox] = await Promise.all([
    start.boundingBox(), help.boundingBox(), reason.boundingBox(), speech.boundingBox(), privacy.boundingBox(),
  ]);
  expect(startBox!.y).toBeLessThan(helpBox!.y);
  expect(helpBox!.y).toBeLessThan(reasonBox!.y);
  expect(helpBox!.y).toBeLessThan(speechBox!.y);
  expect(helpBox!.y).toBeLessThan(privacyBox!.y);
  await start.click();
  await expect(page.getByRole('heading', { name: '家庭陪练开始前' })).toBeVisible();
});

test('P1 safe-action progress advances only after all simulated steps are confirmed', async ({ page }) => {
  await page.goto('/#/practice/S01?new=1');
  const progress = page.getByRole('progressbar', { name: '已完成的安全动作轮次' });
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeDisabled();
  await completeSimulator(page);
  await expect(progress).toHaveAttribute('aria-valuenow', '1');
});

test('P1 A4 action card is printable and remains readable at 320px', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => { document.body.dataset.printed = 'true'; }; });
  await page.setViewportSize({ width: 320, height: 860 });
  await page.goto('/#/action-card');
  await expect(page.getByRole('heading', { name: '安全行动卡' })).toBeVisible();
  await expect(page.locator('.action-card-steps li')).toHaveCount(6);
  await page.getByRole('button', { name: '打印安全行动卡' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'true');
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client + 1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: '主要导航' })).toBeHidden();
  await expect(page.locator('.print-action-card')).toBeVisible();
});
