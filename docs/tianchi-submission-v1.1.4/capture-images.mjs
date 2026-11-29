import { chromium, expect } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = 'https://silverguard-safety-eg5r8z7eo50.qoder.zone';
const root = import.meta.dirname;
const images = join(root, 'images');
mkdirSync(images, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

try {
  await page.goto(`${base}/?submission=2026-11-29`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: '今天，练一练防骗本领' }).waitFor();
  await page.screenshot({ path: join(images, '01-home.png') });

  await page.goto(`${base}/#/scenarios`);
  await page.getByRole('heading', { name: '选择一个安全练习' }).waitFor();
  await page.screenshot({ path: join(images, '02-scenarios.png') });

  await page.goto(`${base}/#/practice/S01?new=1`);
  await page.getByRole('heading', { name: '你会怎么做？' }).waitFor();
  await page.getByRole('button', { name: '把验证码告诉对方' }).click();
  await page.getByText('这个选择需要调整').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(images, '03-s01-feedback.png') });

  await page.getByRole('button', { name: '再试一次' }).click();
  await page.getByRole('button', { name: '拒绝提供验证码' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.getByRole('button', { name: '确认完成模拟安全动作' }).waitFor();
  await page.evaluate(() => {
    const area = document.querySelector('.safe-action-area');
    area?.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -130);
  });
  await page.screenshot({ path: join(images, '04-safe-actions.png') });

  async function checkAllSteps() {
    const steps = page.locator('.simulator-step');
    const count = await steps.count();
    for (let index = 0; index < count; index += 1) {
      const step = steps.nth(index);
      if (await step.getAttribute('aria-pressed') !== 'true' && await step.isEnabled()) await step.click();
    }
    await expect(page.getByRole('button', { name: '确认完成模拟安全动作', exact: true })).toBeEnabled();
  }

  await checkAllSteps();
  await page.getByRole('button', { name: '确认完成模拟安全动作', exact: true }).click();
  await page.getByRole('button', { name: '结束联系，自己查找官方渠道' }).click();
  await page.getByRole('button', { name: '继续安全动作' }).click();
  await page.getByText('自己查找官方入口', { exact: true }).waitFor();
  await checkAllSteps();
  await page.getByRole('button', { name: '确认完成模拟安全动作', exact: true }).click();
  await page.getByRole('heading', { name: '这次练习完成了' }).waitFor();
  await page.getByRole('link', { name: '查看学习成长' }).click();
  await page.getByRole('heading', { name: '学习成长' }).waitFor();
  await page.screenshot({ path: join(images, '05-growth.png') });

  await page.goto(`${base}/#/settings`);
  await page.getByRole('checkbox', { name: /家庭陪练模式/ }).check();
  await page.getByText('设置已保存。').waitFor();
  await page.goto(`${base}/#/practice/S02?new=1`);
  await page.getByRole('heading', { name: '家庭陪练开始前' }).waitFor();
  await page.screenshot({ path: join(images, '06-family-briefing.png') });

  await page.goto(`${base}/#/help`);
  await page.getByText('以下是真实求助信息，不是演练').waitFor();
  await page.evaluate(() => window.scrollTo(0, 250));
  await page.screenshot({ path: join(images, '07-help.png') });

  await page.goto(`${base}/#/action-card`);
  await page.getByRole('heading', { name: '安全行动卡' }).waitFor();
  await page.emulateMedia({ media: 'print' });
  await page.screenshot({ path: join(images, '08-action-card.png'), fullPage: true });

  copyFileSync(
    join(import.meta.dirname, '..', '..', 'release', 'v1.1.4', 'final-recheck', 'mobile-recheck', 'real-device-feedback', 'device-bottom-crop.png'),
    join(images, '09-iphone-before.png'),
  );
  copyFileSync(
    join(import.meta.dirname, '..', '..', 'release', 'v1.1.4', 'final-recheck', 'mobile-recheck', 'iphone-webkit-v114-home.png'),
    join(images, '10-iphone-after.png'),
  );
  copyFileSync(
    join(import.meta.dirname, '..', '..', 'release', 'v1.1.4', 'final-recheck', 'mobile-recheck', 'iphone-webkit-v114-home-top.png'),
    join(images, '11-iphone-home.png'),
  );
  console.log(`Captured submission images in ${images}`);
} finally {
  await browser.close();
}
