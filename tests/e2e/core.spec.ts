import { expect, test, type Page } from '@playwright/test';
import { completeSimulator } from './training';
import { getScenario } from '../../src/content/scenarios';

async function readStore(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open('silverguard');
    const db = await new Promise<IDBDatabase>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    const read = <T,>(store: string) => new Promise<T[]>((resolve, reject) => {
      const query = db.transaction(store, 'readonly').objectStore(store).getAll();
      query.onsuccess = () => resolve(query.result as T[]); query.onerror = () => reject(query.error);
    });
    const attempts = await read<{ id: string; scenarioId: string; status: string; nodeId: string; events: { kind: string; safety?: string; choiceId?: string }[] }>('attempts');
    const meta = await read<{ key: string; value: string }>('meta');
    db.close();
    return { attempts, meta };
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: '银龄守护首页' })).toBeVisible();
  await expect(page.getByText('SpeechLab')).toHaveCount(0);
});

async function completeS01(page: Page, unsafe = false, restart = true) {
  await page.goto(restart ? '/#/practice/S01?new=1' : '/#/practice/S01');
  await expect(page.getByRole('heading', { name: '你会怎么做？' })).toBeVisible();
  await page.getByRole('button', { name: unsafe ? '把验证码告诉对方' : '拒绝提供验证码' }).click();
  if (unsafe) {
    await expect(page.getByText('这个选择需要调整')).toBeVisible();
    await page.getByRole('button', { name: '再试一次' }).click();
    await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  }
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeDisabled();
  await completeSimulator(page);
  await page.getByRole('button', { name: '结束联系，自己查找官方渠道' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await completeSimulator(page);
  await expect(page.getByRole('heading', { name: '这次练习完成了' })).toBeVisible();
  await expect.poll(async () => (await readStore(page)).attempts[0]?.status).toBe('completed');
}

test('E01 new visitor starts directly with a clear simulation label', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '今天，练一练防骗本领' })).toBeVisible();
  await expect(page.getByRole('button', { name: '开始安全练习' })).toBeVisible();
  await expect(page.getByRole('link', { name: '查看真实求助指南' })).toBeVisible();
  await expect(page.getByRole('link', { name: '查看官方求助说明' })).toBeVisible();
  await expect(page.locator('input')).toHaveCount(0);
  await page.getByRole('button', { name: '开始安全练习' }).click();
  await expect(page.getByText('模拟演练 · 不会联系任何人')).toBeVisible();
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
});

test('E02 safe branch stores the real action and completed state', async ({ page }) => {
  await completeS01(page);
  const store = await readStore(page);
  expect(store.attempts).toHaveLength(1);
  expect(store.attempts[0].status).toBe('completed');
  expect(store.attempts[0].events.filter((event) => event.kind === 'choice')).toHaveLength(2);
  expect(store.attempts[0].events.filter((event) => event.kind === 'safe_action')).toHaveLength(2);
  expect(store.meta.find((item) => item.key === 'activeAttempt')).toBeUndefined();
});

test('E03 unsafe branch preserves the first result and recommends cross-scenario review', async ({ page }) => {
  await completeS01(page, true);
  const store = await readStore(page);
  expect(store.attempts[0].events[0]).toMatchObject({ choiceId: 's01-b', safety: 'needs_review' });
  expect(store.attempts[0].events.some((event) => event.choiceId === 's01-a')).toBe(true);
  await expect(page.getByText('另有 1 次纠正选择')).toBeVisible();
  await expect(page.getByRole('link', { name: /再练：消息里的信息保护/ })).toHaveAttribute('href', /S07\?new=1/);
  await page.getByRole('link', { name: '查看学习成长' }).click();
  await expect(page.getByText('建议复习').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: '下一步练什么' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '当前技能需要' })).toBeVisible();
  await expect(page.locator('.growth-card')).not.toHaveAttribute('open', '');
  await expect(page.locator('.history-section')).not.toHaveAttribute('open', '');
  await page.locator('.history-section > summary').click();
  await page.locator('.history-card > summary').click();
  await expect(page.getByText('把验证码告诉对方')).toBeVisible();
});

test('E05 refresh and exit restore the real node without completion', async ({ page }) => {
  await page.goto('/#/practice/S01?new=1');
  await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeVisible();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeVisible();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeDisabled();
  expect((await readStore(page)).attempts[0].status).toBe('in_progress');
  await page.getByRole('button', { name: '退出并保留进度' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '退出并保留进度' }).click();
  await expect(page.getByRole('button', { name: '继续上次练习' })).toBeVisible();
  expect((await readStore(page)).attempts[0].status).toBe('in_progress');
  await page.getByRole('button', { name: '继续上次练习' }).click();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeVisible();
});

test('E05 skip is recorded as skipped, never as mastery', async ({ page }) => {
  await page.goto('/#/practice/S02?new=1');
  await page.getByRole('button', { name: '按对方要求开启共享' }).click();
  await page.getByRole('button', { name: '跳过练习' }).click();
  await page.getByRole('button', { name: '确认跳过' }).click();
  await expect(page.getByRole('heading', { name: '学习成长' })).toBeVisible();
  const store = await readStore(page);
  expect(store.attempts[0].status).toBe('abandoned');
  expect(store.attempts[0].events.at(-1)?.kind).toBe('skip');
  await page.locator('.history-section > summary').click();
  await expect(page.getByText('已跳过')).toBeVisible();
});

test('E06 large and largest text reflow at 320/375/390/430 without overflow', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('button', { name: /最大/ }).click();
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto('/#/practice/S01');
    await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
    const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(dimensions.scroll, `overflow at ${width}`).toBeLessThanOrEqual(dimensions.client + 1);
    const box = await page.getByRole('button', { name: '拒绝提供验证码' }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(56);
    const nav = await page.getByRole('navigation', { name: '主要导航' }).boundingBox();
    expect(nav!.y + nav!.height).toBeGreaterThanOrEqual(859);
    for (const link of await page.getByRole('navigation', { name: '主要导航' }).getByRole('link').all()) {
      const linkBox = await link.boundingBox();
      expect(860 - (linkBox!.y + linkBox!.height), `nav link clearance at ${width}`).toBeGreaterThanOrEqual(46);
    }
  }
});

test('E12 home and growth priorities stay usable across final viewport matrix', async ({ page }) => {
  await completeS01(page);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: /最大/ }).click();
  for (const width of [320, 375, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto('/#/');
    await expect(page.getByRole('link', { name: '查看官方求助说明' })).toBeVisible();
    const home = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(home.scroll, `home overflow at ${width}`).toBeLessThanOrEqual(home.client + 1);
    await page.goto('/#/review');
    await expect(page.getByRole('heading', { name: '下一步练什么' })).toBeVisible();
    const growth = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(growth.scroll, `growth overflow at ${width}`).toBeLessThanOrEqual(growth.client + 1);
    const recommendation = await page.getByRole('heading', { name: '下一步练什么' }).boundingBox();
    const skills = await page.getByRole('heading', { name: '当前技能需要' }).boundingBox();
    const growthStats = await page.locator('.growth-card').boundingBox();
    expect(recommendation!.y).toBeLessThan(skills!.y);
    expect(skills!.y).toBeLessThan(growthStats!.y);
  }
});

test('E07 keyboard focus, 200 percent zoom and dialog focus return', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/#/practice/S01?new=1');
  const decisionHeading = page.getByRole('heading', { name: '你会怎么做？' });
  await expect(decisionHeading).toBeVisible();
  await page.bringToFront();
  await decisionHeading.focus();
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
  const skipLink = page.getByRole('link', { name: '跳到主要内容' });
  await skipLink.focus();
  await expect(skipLink).toBeFocused();
  const focused = await page.evaluate(() => ({ tag: document.activeElement?.tagName, outline: getComputedStyle(document.activeElement!).outlineStyle }));
  expect(['A', 'BUTTON']).toContain(focused.tag);
  expect(focused.outline).not.toBe('none');
  const exitButton = page.getByRole('button', { name: '退出并保留进度' });
  await exitButton.focus();
  await expect(exitButton).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '退出并保留进度' })).toBeFocused();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client + 1);
});

test('E08 simulated area makes no external requests and has no real input or links', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => { if (!request.url().startsWith('http://127.0.0.1:4317')) external.push(request.url()); });
  await page.goto('/#/practice/S02?new=1');
  await page.getByRole('button', { name: '按对方要求开启共享' }).click();
  await page.getByRole('button', { name: '再试一次' }).click();
  await page.getByRole('button', { name: '拒绝共享屏幕' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeVisible();
  expect(external).toEqual([]);
  await expect(page.locator('main a[href^="tel:"], main a[href^="sms:"], main input, main form')).toHaveCount(0);
});

test('E09 real help clearly separates 110 and 96110 and provides official sources', async ({ page }) => {
  await page.goto('/#/help');
  await expect(page.getByText('以下是真实求助信息，不是演练')).toBeVisible();
  await expect(page.getByText('不替代 110 报警')).toBeVisible();
  await expect(page.getByText('追回难度极大，不能承诺追回')).toBeVisible();
  await expect(page.getByRole('link', { name: /南京反诈专用号码/ })).toHaveAttribute('href', 'https://gaj.nanjing.gov.cn/njsgaj/202103/t20210331_2865220.html');
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
});

test('E10 unsupported speech leaves the full text training path usable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true }));
  await page.reload();
  await page.goto('/#/practice/S01');
  await expect(page.getByText('此浏览器不支持朗读，可直接阅读文字。')).toBeVisible();
  await completeS01(page, false, false);
});

test('E11 confirmed deletion removes real records and settings', async ({ page }) => {
  await completeS01(page);
  await page.goto('/#/settings');
  await page.getByRole('checkbox', { name: /高对比度/ }).click();
  await expect(page.getByRole('checkbox', { name: /高对比度/ })).toBeChecked();
  await page.getByRole('button', { name: '删除全部学习记录和设置' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '确认删除' }).click();
  await expect(page.getByText('本机学习记录和设置已删除。')).toBeVisible();
  const store = await readStore(page);
  expect(store.attempts).toEqual([]);
  expect(store.meta).toEqual([]);
  await expect(page.getByRole('checkbox', { name: /高对比度/ })).not.toBeChecked();
});

test('E11 storage failure is explicit and allows temporary practice without claiming persistence', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get: () => { throw new Error('IndexedDB disabled for fallback test'); }, configurable: true }));
  await page.reload();
  await expect(page.getByRole('heading', { name: '今天，练一练防骗本领' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('不会保存');
  await page.getByRole('button', { name: '开始安全练习' }).click();
  await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await expect(page.getByRole('button', { name: '确认完成模拟安全动作' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /保存成功|已保存/ })).toHaveCount(0);
});

test('E11 competing tabs cannot record two choices at one node', async ({ page, context }) => {
  await page.goto('/#/practice/S01?new=1');
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  const second = await context.newPage();
  await second.goto('/#/practice/S01');
  await expect(second.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  await Promise.all([
    page.getByRole('button', { name: '拒绝提供验证码' }).dispatchEvent('click'),
    second.getByRole('button', { name: '把验证码告诉对方' }).dispatchEvent('click'),
  ]);
  await expect.poll(async () => (await readStore(page)).attempts[0]?.events.length).toBe(1);
  await second.close();
});

test('E12 direct routes and refresh work with empty and existing data', async ({ page }) => {
  for (const route of ['/#/', '/#/scenarios', '/#/review', '/#/help', '/#/action-card', '/#/settings', '/#/practice/S08']) {
    await page.goto(route);
    await page.reload();
    await expect(page.locator('h1')).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: '核实后再决定' })).toBeVisible();
});

test('U10 content version mismatch preserves history and requires a new attempt', async ({ page }) => {
  const snapshot = structuredClone(getScenario('S01')!);
  snapshot.version = 1;
  await page.evaluate(async (scenarioSnapshot) => {
    const request = indexedDB.open('silverguard');
    const db = await new Promise<IDBDatabase>((resolve) => { request.onsuccess = () => resolve(request.result); });
    const id = crypto.randomUUID();
    const tx = db.transaction(['attempts', 'meta'], 'readwrite');
    tx.objectStore('attempts').put({ id, scenarioId: 'S01', scenarioVersion: 1, scenarioSnapshot, mode: 'learning', status: 'in_progress', nodeId: scenarioSnapshot.startId, revision: 0, stateVersion: 0, events: [], startedAt: Date.now() });
    tx.objectStore('meta').put({ key: 'activeAttempt', value: id });
    await new Promise<void>((resolve) => { tx.oncomplete = () => resolve(); });
    db.close();
  }, snapshot);
  await page.reload();
  await page.goto('/#/practice/S01');
  await expect(page.getByRole('heading', { name: '练习内容已更新' })).toBeVisible();
  await page.getByRole('button', { name: '重新开始' }).click();
  await expect(page.getByRole('button', { name: '拒绝提供验证码' })).toBeVisible();
  const store = await readStore(page);
  expect(store.attempts).toHaveLength(2);
  expect(store.attempts.some((attempt) => attempt.status === 'abandoned')).toBe(true);
  expect(store.attempts.some((attempt) => attempt.status === 'in_progress')).toBe(true);
});
