import { expect, test } from '@playwright/test';
import { SCENARIOS } from '../../src/content/scenarios';
import { followPath, safePath } from './training';

for (const scenario of SCENARIOS) {
  test(`${scenario.id} legal and correction paths complete through real safe actions`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: '银龄守护首页' })).toBeVisible();
    for (const correction of [false, true]) {
      await page.goto(`/#/practice/${scenario.id}?new=1`);
      await followPath(page, safePath(scenario, correction));
      await expect(page.getByRole('heading', { name: '这次练习完成了' })).toBeVisible();
      await expect(page.getByText('你亲自完成了模拟安全动作')).toBeVisible();
    }
    const readAttempts = () => page.evaluate(async () => {
      const request = indexedDB.open('silverguard');
      const db = await new Promise<IDBDatabase>((resolve) => { request.onsuccess = () => resolve(request.result); });
      const result = await new Promise<{ status: string; events: { at: number; safety?: string; kind: string }[] }[]>((resolve) => {
        const query = db.transaction('attempts').objectStore('attempts').getAll();
        query.onsuccess = () => resolve(query.result);
      });
      db.close();
      return result.sort((a, b) => {
        const first = a.events[0];
        const second = b.events[0];
        return (first?.at ?? 0) - (second?.at ?? 0);
      });
    });
    await expect.poll(async () => (await readAttempts()).map((attempt) => attempt.status)).toEqual(['completed', 'completed']);
    const attempts = await readAttempts();
    expect(attempts).toHaveLength(2);
    expect(attempts.every((attempt) => attempt.status === 'completed')).toBe(true);
    expect(attempts[1].events.some((event) => event.safety === 'needs_review')).toBe(true);
    expect(attempts[1].events[0].safety).toBe('needs_review');
  });
}
