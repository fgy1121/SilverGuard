import { expect, type Page } from '@playwright/test';
import { getNode } from '../../src/content/scenarios';
import type { Scenario } from '../../src/core/types';

export type Step = { kind: 'choice' | 'action' | 'simulator'; label: string };

export function safePath(scenario: Scenario, unsafeFirst = false): Step[] {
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
      if (!node.retry) {
        steps.push({ kind: 'action', label: '继续安全动作' });
        nodeId = node.safeActionId;
      } else throw new Error('Retry steps must be explicit');
    } else if (node.kind === 'safeAction') {
      steps.push({ kind: 'simulator', label: node.actionLabel });
      nodeId = node.nextId;
    }
  }
  throw new Error('Path did not finish');
}

export async function completeSimulator(page: Page) {
  const steps = page.locator('.simulator-step');
  await expect(steps.first()).toBeVisible();
  const labels = await page.locator('.simulator-step > span:last-child').allTextContents();
  for (const label of labels) {
    await page.getByRole('button', { name: label, exact: true }).click();
  }
  await page.getByRole('button', { name: '确认完成模拟安全动作', exact: true }).click();
}

export async function followPath(page: Page, steps: Step[]) {
  for (const step of steps) {
    if (step.kind === 'simulator') await completeSimulator(page);
    else await page.getByRole('button', { name: step.label, exact: true }).click();
  }
}
