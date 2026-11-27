import { expect, test, type Page } from '@playwright/test';
import { getScenario } from '../../src/content/scenarios';
import { completeSimulator } from './training';

async function readAttempts(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open('silverguard');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const query = db.transaction('attempts').objectStore('attempts').getAll();
    const records = await new Promise<Record<string, unknown>[]>((resolve) => { query.onsuccess = () => resolve(query.result); });
    db.close();
    return records;
  });
}

test('V111 simulator restores partial progress after refresh', async ({ page }) => {
  await page.goto('/#/practice/S01?new=1');
  await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  const step = page.locator('.simulator-step').first();
  await step.click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('.simulator-step').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeEnabled();
});

test('V111 contact and screen-share simulations expose state transitions', async ({ page }) => {
  await page.goto('/#/practice/S09?new=1');
  await page.getByRole('button', { name: '拒绝远程控制，结束联系' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await expect(page.getByText('模拟联系正在接通')).toBeVisible();
  await page.locator('.simulator-step').click();
  await expect(page.getByText('模拟联系已结束')).toBeVisible();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).click();
  await page.getByRole('button', { name: '通过官方渠道咨询，并保留记录' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await completeSimulator(page);
  await expect(page.getByRole('heading', { name: '这次练习完成了' })).toBeVisible();

  await page.goto('/#/practice/S02?new=1');
  await page.getByRole('button', { name: '拒绝共享屏幕' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await expect(page.getByText('模拟屏幕共享正在进行')).toBeVisible();
  await page.locator('.simulator-step').click();
  await expect(page.getByText('模拟屏幕共享已结束')).toBeVisible();
});

test('V111 direct restart asks once and preserves the replaced attempt', async ({ page }) => {
  await page.goto('/#/practice/S01?new=1');
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  await page.goto('/#/practice/S01?new=1');
  await expect(page.getByRole('heading', { name: '重新开始这个情景？' })).toBeVisible();
  await expect(page.getByRole('button', { name: '确认重新开始' })).toHaveCount(1);
  await page.getByRole('button', { name: '确认重新开始' }).click();
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  await expect(page.getByRole('button', { name: '确认重新开始' })).toHaveCount(0);
  const records = await readAttempts(page);
  expect(records).toHaveLength(2);
  expect(records.some((record) => record.status === 'abandoned' && record.exitReason === 'replaced')).toBe(true);
});

test('V111 switching scenarios from a direct route has continue switch and return actions', async ({ page }) => {
  await page.goto('/#/practice/S01?new=1');
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  await page.goto('/#/practice/S02?new=1');
  await expect(page.getByRole('heading', { name: '当前还有未完成的练习' })).toBeVisible();
  await expect(page.getByRole('link', { name: '继续当前练习' })).toBeVisible();
  await expect(page.getByRole('link', { name: '返回情景库' })).toBeVisible();
  await page.getByRole('button', { name: '放弃并开始新练习' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.getByRole('dialog').getByRole('button', { name: '确认换练' }).click();
  await expect(page.getByRole('button', { name: '拒绝共享屏幕' })).toBeVisible();
});

test('V111 corrupt active record is preserved while its pointer is repaired', async ({ page }) => {
  await page.goto('/#/practice/S01?new=1');
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  await page.evaluate(async () => {
    const request = indexedDB.open('silverguard');
    const db = await new Promise<IDBDatabase>((resolve) => { request.onsuccess = () => resolve(request.result); });
    const tx = db.transaction(['attempts', 'meta'], 'readwrite');
    tx.objectStore('attempts').put({ id: 'corrupt-active', scenarioId: 'S01', unexpected: true });
    tx.objectStore('meta').put({ key: 'activeAttempt', value: 'corrupt-active' });
    await new Promise<void>((resolve) => { tx.oncomplete = () => resolve(); });
    db.close();
  });
  await page.reload();
  await expect(page.getByText(/已隔离 1 条无法识别的本机记录/)).toBeVisible();
  await page.goto('/#/practice/S01');
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  const records = await readAttempts(page);
  expect(records.some((record) => record.id === 'corrupt-active' && record.unexpected === true)).toBe(true);
  const activeId = await page.evaluate(async () => {
    const request = indexedDB.open('silverguard');
    const db = await new Promise<IDBDatabase>((resolve) => { request.onsuccess = () => resolve(request.result); });
    const query = db.transaction('meta').objectStore('meta').get('activeAttempt');
    const record = await new Promise<{ value?: string } | undefined>((resolve) => { query.onsuccess = () => resolve(query.result); });
    db.close();
    return record?.value;
  });
  expect(records.some((record) => record.id === activeId && record.status === 'in_progress')).toBe(true);
});

test('V111 speech query failure stays inside the text fallback', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { getVoices: () => { throw new Error('voice query failed'); }, addEventListener: () => {}, removeEventListener: () => {}, cancel: () => {} },
    });
  });
  await page.goto('/#/practice/S01?new=1');
  await page.getByRole('button', { name: '朗读本页' }).click();
  if (await page.evaluate(() => 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window)) {
    await expect(page.getByText('语音查询没有成功。请直接阅读文字，练习不受影响。')).toBeVisible();
  } else {
    await expect(page.getByText('此浏览器不支持朗读，可直接阅读文字。')).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: '你会怎么做？' })).toBeVisible();
});

test('V111 completed S08 records both required safe actions', async ({ page }) => {
  const scenario = getScenario('S08')!;
  await page.goto('/#/practice/S08?new=1');
  const first = scenario.nodes.find((node) => node.id === scenario.startId);
  expect(first?.kind).toBe('choice');
  if (first?.kind !== 'choice') return;
  await page.getByRole('button', { name: first.choices.find((choice) => choice.safety === 'protective')!.label }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.locator('.simulator-step').first().click();
  await page.locator('.simulator-step').nth(1).click();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).click();
  await page.getByRole('button', { name: '不提供验证码，通过官方应用内渠道核实' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.locator('.simulator-step').first().click();
  await page.locator('.simulator-step').nth(1).click();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).click();
  await expect(page.getByRole('heading', { name: '这次练习完成了' })).toBeVisible();
  const records = await readAttempts(page);
  const events = records[0].events as { kind: string }[];
  expect(events.filter((event) => event.kind === 'safe_action')).toHaveLength(2);
});
