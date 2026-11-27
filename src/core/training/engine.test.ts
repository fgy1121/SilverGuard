import { describe, expect, it } from 'vitest';
import { SCENARIOS, getNode, getScenario } from '../../content/scenarios';
import { abandonAttempt, advanceToSafeAction, beginAttempt, completeSafeAction, retryChoice, selectChoice } from './engine';
import { validateAllScenarios, validateScenario } from './validate';
import type { Attempt, Scenario } from '../types';

function firstNode(scenario: Scenario, kind: 'choice' | 'safeAction' | 'summary') {
  return scenario.nodes.find((node) => node.kind === kind)!;
}

function finishProtective(attempt: Attempt, scenario: Scenario, now = 1000) {
  let current = attempt;
  let guard = 0;
  while (current.status === 'in_progress' && guard++ < 20) {
    const node = getNode(scenario, current.nodeId)!;
    if (node.kind === 'choice') {
      const selected = node.choices.find((item) => item.safety === 'protective') ?? node.choices.find((item) => item.safety === 'uncertain')!;
      current = selectChoice(current, scenario, selected.id, now + guard)!;
    } else if (node.kind === 'safeAction') {
      current = completeSafeAction(current, scenario, now + guard)!;
    } else if (node.kind === 'feedback' && !node.retry) {
      current = advanceToSafeAction(current, scenario)!;
    } else throw new Error(`Unexpected node ${current.nodeId}`);
  }
  return current;
}

describe('U01 all scenario graphs', () => {
  it('has unique valid reachable content and protective completion paths', () => {
    expect(SCENARIOS).toHaveLength(9);
    expect(validateAllScenarios()).toEqual([]);
    SCENARIOS.forEach(validateScenario);
  });
  it('detects invalid references and duplicate IDs', () => {
    const broken = structuredClone(SCENARIOS[0]);
    broken.nodes[0].id = broken.nodes[1].id;
    broken.nodes.push({ id: 'orphan', kind: 'summary', text: '孤立', skills: [] });
    expect(validateScenario(broken)).toEqual(expect.arrayContaining([expect.stringContaining('duplicate'), expect.stringContaining('unreachable')]));
  });
});

describe.each(SCENARIOS)('$id state machine', (scenario) => {
  it('completes only after the user performs each safe action', () => {
    let attempt = beginAttempt(scenario, 100, `test-${scenario.id}`);
    const firstChoice = firstNode(scenario, 'choice');
    if (firstChoice.kind !== 'choice') throw new Error('missing choice');
    const selected = firstChoice.choices.find((item) => item.safety !== 'needs_review')!;
    attempt = selectChoice(attempt, scenario, selected.id, 101)!;
    expect(attempt.status).toBe('in_progress');
    expect(attempt.nodeId).toBe(selected.nextId);
    expect(attempt.events).toHaveLength(1);
    expect(attempt.events[0].safety).toBe(selected.safety);
    const completed = finishProtective(attempt, scenario, 200);
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).toBeDefined();
    expect(completed.events.filter((event) => event.kind === 'safe_action').length).toBeGreaterThan(0);
    expect(completed.events.at(-1)?.kind).toBe('safe_action');
    completed.events.filter((event) => event.kind === 'safe_action').forEach((event) => {
      expect(event.relatedChoiceEventId).toBeDefined();
      expect(completed.events.find((candidate) => candidate.id === event.relatedChoiceEventId)?.kind).toBe('choice');
    });
  });

  it('explains an unsafe choice, preserves it, and retries the same decision', () => {
    let attempt = beginAttempt(scenario, 100, `retry-${scenario.id}`);
    const node = firstNode(scenario, 'choice');
    if (node.kind !== 'choice') throw new Error('missing choice');
    const unsafe = node.choices.find((item) => item.safety === 'needs_review')!;
    attempt = selectChoice(attempt, scenario, unsafe.id, 101)!;
    expect(attempt.events[0]).toMatchObject({ choiceId: unsafe.id, safety: 'needs_review' });
    expect(attempt.nodeId).toBe(unsafe.nextId);
    const feedback = getNode(scenario, attempt.nodeId)!;
    expect(feedback.kind).toBe('feedback');
    if (feedback.kind !== 'feedback') return;
    expect(feedback.retry).toBe(true);
    const retried = retryChoice(attempt, scenario)!;
    expect(retried.nodeId).toBe(node.id);
    expect(retried.events).toHaveLength(2);
    expect(retried.events[1]).toMatchObject({ kind: 'retry', seq: 2 });
    expect(retried.events.map((event) => event.id)).toEqual([`${retried.id}:1`, `${retried.id}:2`]);
    const repeatedUnsafe = selectChoice(retried, scenario, unsafe.id, 150)!;
    expect(repeatedUnsafe.events.filter((event) => event.kind === 'choice' && event.choiceId === unsafe.id)).toHaveLength(2);
    expect(repeatedUnsafe.events[0]).toMatchObject({ choiceId: unsafe.id, safety: 'needs_review' });
    expect(finishProtective(retried, scenario, 200).status).toBe('completed');
    expect(retried.events[0].safety).toBe('needs_review');
  });

  it('ignores repeated choice and safe-action events', () => {
    let attempt = beginAttempt(scenario, 100, `duplicate-${scenario.id}`);
    const node = firstNode(scenario, 'choice');
    if (node.kind !== 'choice') throw new Error('missing choice');
    const selected = node.choices.find((item) => item.safety !== 'needs_review')!;
    attempt = selectChoice(attempt, scenario, selected.id, 101)!;
    expect(selectChoice(attempt, scenario, selected.id, 102)).toBeNull();
    attempt = { ...attempt, nodeId: getNode(scenario, attempt.nodeId)!.kind === 'feedback' ? (getNode(scenario, attempt.nodeId) as { safeActionId: string }).safeActionId : attempt.nodeId };
    const action = getNode(scenario, attempt.nodeId)!;
    expect(action.kind).toBe('safeAction');
    const next = completeSafeAction(attempt, scenario, 103)!;
    expect(completeSafeAction(next, scenario, 104)).toBeNull();
    expect(next.events.filter((event) => event.kind === 'safe_action')).toHaveLength(1);
  });
});

describe('U04/U06/U10', () => {
  it('treats uncertainty as a valid pause, not a dangerous action', () => {
    const scenario = getScenario('S01')!;
    let attempt = beginAttempt(scenario, 100, 'uncertain');
    const node = getNode(scenario, scenario.startId)!;
    if (node.kind !== 'choice') throw new Error('missing choice');
    const uncertain = node.choices.find((item) => item.safety === 'uncertain')!;
    attempt = selectChoice(attempt, scenario, uncertain.id, 101)!;
    expect(attempt.events[0].safety).toBe('uncertain');
    expect(finishProtective(attempt, scenario).status).toBe('completed');
  });

  it('advances from feedback without recording a safe action before the action node', () => {
    const scenario = getScenario('S01')!;
    let attempt = beginAttempt(scenario, 100, 'feedback-advance');
    attempt = selectChoice(attempt, scenario, 's01-a', 101)!;
    expect(completeSafeAction(attempt, scenario, 102)).toBeNull();
    const advanced = advanceToSafeAction(attempt, scenario)!;
    expect(advanced.nodeId).toBe('s01-safe1');
    expect(advanced.events).toHaveLength(1);
    expect(advanced.events[0].kind).toBe('choice');
    expect(advanceToSafeAction(advanced, scenario)).toBeNull();
  });

  it('does not mark exit or skip as completion', () => {
    const scenario = getScenario('S01')!;
    const active = beginAttempt(scenario, 100, 'exit');
    const left = abandonAttempt(active, 101, 'left');
    const skipped = abandonAttempt(active, 101, 'skipped');
    expect(left.status).toBe('abandoned');
    expect(left.completedAt).toBeUndefined();
    expect(skipped.events.at(-1)?.kind).toBe('skip');
    expect(skipped.status).toBe('abandoned');
  });

  it('restores the exact persisted node and rejects changed content versions', () => {
    const scenario = getScenario('S01')!;
    const restored = JSON.parse(JSON.stringify(beginAttempt(scenario, 100, 'restore'))) as Attempt;
    expect(restored.nodeId).toBe(scenario.startId);
    const newer = { ...scenario, version: scenario.version + 1 };
    expect(selectChoice(restored, newer, 's01-a')).toBeNull();
    expect(completeSafeAction(restored, newer)).toBeNull();
    expect(restored.scenarioVersion).toBe(scenario.version);
  });

  it('S07 changes the protective answer position from S01', () => {
    const s01 = getNode(getScenario('S01')!, 's01-c1')!;
    const s07 = getNode(getScenario('S07')!, 's07-c1')!;
    if (s01.kind !== 'choice' || s07.kind !== 'choice') throw new Error('missing choices');
    expect(s01.choices.findIndex((item) => item.safety === 'protective')).not.toBe(s07.choices.findIndex((item) => item.safety === 'protective'));
  });

  it('balances protective answer positions and gives S08 a verification follow-up', () => {
    const positions = SCENARIOS.map((scenario) => {
      const first = scenario.nodes.find((node) => node.kind === 'choice');
      if (first?.kind !== 'choice') throw new Error('missing first choice');
      return first.choices.findIndex((item) => item.safety === 'protective');
    });
    expect([0, 1, 2].map((position) => positions.filter((item) => item === position).length)).toEqual([3, 3, 3]);
    const s08 = getScenario('S08')!;
    expect(s08.nodes.filter((node) => node.kind === 'choice')).toHaveLength(2);
    expect(s08.nodes.filter((node) => node.kind === 'safeAction')).toHaveLength(2);
  });

  it('increments stateVersion for event and non-event transitions', () => {
    const scenario = getScenario('S01')!;
    const started = beginAttempt(scenario, 100, 'versions');
    const selected = selectChoice(started, scenario, 's01-a', 101)!;
    const advanced = advanceToSafeAction(selected, scenario)!;
    expect(started.stateVersion).toBe(0);
    expect(selected.stateVersion).toBe(1);
    expect(advanced.revision).toBe(selected.revision);
    expect(advanced.stateVersion).toBe(2);
  });
});
