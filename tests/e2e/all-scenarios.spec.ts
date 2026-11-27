import { expect, test } from '@playwright/test';
import { SCENARIOS, getNode } from '../../src/content/scenarios';
import type { Scenario } from '../../src/core/types';

type Step = { kind: 'choice' | 'action'; label: string };
function safePath(scenario: Scenario, unsafeFirst = false): Step[] {
  const steps: Step[] = [];
  let nodeId = scenario.startId;
  let guard = 0;
  while (guard++ < 20) {
    const node = getNode(scenario, nodeId)!;
    if (node.kind === 'summary') return steps;
    if (node.kind === 'choice') {
      const choice = unsafeFirst && steps.length === 0
        ? node.choices.find((item) => item.safety === 'needs_review')!
        : node.choices.find((item) => item.safety === 'protective') ?? node.choices.find((item) => item.safety === 'uncertain')!;
      steps.push({ kind: 'choice', label: choice.label });
      nodeId = choice.nextId;
      if (unsafeFirst && steps.length === 1) {
        steps.push({ kind: 'choice', label: '再试一次' });
        nodeId = node.id;
        unsafeFirst = false;
      }
    } else if (node.kind === 'feedback') {
      if (!node.retry) nodeId = node.safeActionId;
      else throw new Error('Retry steps must be explicit');
    } else if (node.kind === 'safeAction') {
      steps.push({ kind: 'action', label: node.actionLabel });
      nodeId = node.nextId;
    }
  }
  throw new Error('Path did not finish');
}

for (const scenario of SCENARIOS) {
  test(`${scenario.id} legal and correction paths complete through real safe actions`, async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: '银龄守护首页' })).toBeVisible();
    for (const correction of [false, true]) {
      await page.goto(`/#/practice/${scenario.id}?new=1`);
      for (const step of safePath(scenario, correction)) {
        await page.getByRole('button', { name: step.label, exact: true }).click();
      }
      await expect(page.getByRole('heading', { name: '这次练习完成了' })).toBeVisible();
      await expect(page.getByText('你亲自完成了模拟安全动作')).toBeVisible();
    }
    const attempts = await page.evaluate(async () => {
      const request = indexedDB.open('silverguard');
      const db = await new Promise<IDBDatabase>((resolve) => { request.onsuccess = () => resolve(request.result); });
      const result = await new Promise<{ status: string; events: { safety?: string; kind: string }[] }[]>((resolve) => {
        const query = db.transaction('attempts').objectStore('attempts').getAll();
        query.onsuccess = () => resolve(query.result);
      });
      db.close();
      return result;
    });
    expect(attempts).toHaveLength(2);
    expect(attempts.every((attempt) => attempt.status === 'completed')).toBe(true);
    expect(attempts[1].events.some((event) => event.safety === 'needs_review')).toBe(true);
    expect(attempts[1].events[0].safety).toBe('needs_review');
  });
}
