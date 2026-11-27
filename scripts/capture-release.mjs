import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const root = resolve(import.meta.dirname, '..');
const output = resolve(process.env.SILVERGUARD_CAPTURE_DIR ?? join(root, 'release', 'v1.1.1', 'evidence-input', 'screenshots'));
const port = 4319;
mkdirSync(output, { recursive: true });
const server = spawn(process.execPath, ['scripts/serve-static.mjs'], {
  cwd: root,
  env: { ...process.env, SILVERGUARD_STATIC_DIR: join(root, 'dist'), SILVERGUARD_STATIC_PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const browser = await chromium.launch({ headless: true });

try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`);
      if (response.ok) { ready = true; break; }
    } catch {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
    }
  }
  if (!ready) throw new Error('Static server did not start');

  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.getByRole('heading', { name: '今天，练一练防骗本领' }).waitFor();
  await page.screenshot({ path: join(output, 'desktop-home.png'), fullPage: true });

  await page.goto(`http://127.0.0.1:${port}/#/scenarios`);
  await page.getByRole('heading', { name: '选一个情景，开始练习' }).waitFor();
  await page.screenshot({ path: join(output, 'desktop-scenarios.png'), fullPage: true });

  await page.goto(`http://127.0.0.1:${port}/#/practice/S01?new=1`);
  await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  await page.screenshot({ path: join(output, 'desktop-feedback.png'), fullPage: true });
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.screenshot({ path: join(output, 'desktop-safe-action.png'), fullPage: true });
  await page.locator('.simulator-step').click();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).click();
  await page.getByRole('button', { name: '结束联系，自己查找官方渠道' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.locator('.simulator-step').first().click();
  await page.locator('.simulator-step').nth(1).click();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).click();
  await page.getByRole('heading', { name: '这次练习完成了' }).waitFor();
  await page.screenshot({ path: join(output, 'desktop-completion.png'), fullPage: true });
  await page.getByRole('link', { name: '查看学习成长' }).click();
  await page.screenshot({ path: join(output, 'desktop-review.png'), fullPage: true });

  await page.goto(`http://127.0.0.1:${port}/#/help`);
  await page.screenshot({ path: join(output, 'desktop-help.png'), fullPage: true });
  await page.goto(`http://127.0.0.1:${port}/#/settings`);
  await page.screenshot({ path: join(output, 'desktop-settings.png'), fullPage: true });
  await page.close();

  const mobile = await browser.newPage({ viewport: { width: 320, height: 740 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await mobile.goto(`http://127.0.0.1:${port}/`);
  await mobile.getByRole('heading', { name: '今天，练一练防骗本领' }).waitFor();
  await mobile.screenshot({ path: join(output, 'mobile-home.png'), fullPage: true });
  await mobile.goto(`http://127.0.0.1:${port}/#/practice/S02?new=1`);
  await mobile.getByRole('button', { name: '拒绝共享屏幕' }).waitFor();
  await mobile.screenshot({ path: join(output, 'mobile-practice.png'), fullPage: true });
  await mobile.close();
  console.log(`Captured final-build screenshots in ${output}`);
} finally {
  await browser.close();
  server.kill();
}
