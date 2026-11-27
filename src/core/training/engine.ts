import { getChoice, getNode } from '../../content/scenarios';
import type { Attempt, DecisionEvent, Scenario } from '../types';

export function beginAttempt(scenario: Scenario, now = Date.now(), id: string = crypto.randomUUID()): Attempt {
  return {
    id, scenarioId: scenario.id, scenarioVersion: scenario.version, mode: 'learning',
    status: 'in_progress', nodeId: scenario.startId, events: [], startedAt: now,
  };
}

function withEvent(attempt: Attempt, event: DecisionEvent): Attempt {
  return { ...attempt, events: [...attempt.events, event] };
}

export function selectChoice(attempt: Attempt, scenario: Scenario, choiceId: string, now = Date.now()): Attempt | null {
  if (attempt.status !== 'in_progress' || attempt.scenarioId !== scenario.id || attempt.scenarioVersion !== scenario.version) return null;
  const node = getNode(scenario, attempt.nodeId);
  const selected = getChoice(scenario, attempt.nodeId, choiceId);
  if (node?.kind !== 'choice' || !selected) return null;
  const event: DecisionEvent = {
    id: `${attempt.id}:${attempt.nodeId}:${selected.id}`, nodeId: attempt.nodeId,
    choiceId: selected.id, kind: 'choice', skills: selected.skills, safety: selected.safety, at: now,
  };
  if (attempt.events.some((item) => item.id === event.id)) return null;
  return withEvent({ ...attempt, nodeId: selected.nextId }, event);
}

export function retryChoice(attempt: Attempt, scenario: Scenario): Attempt | null {
  if (attempt.status !== 'in_progress') return null;
  const node = getNode(scenario, attempt.nodeId);
  if (node?.kind !== 'feedback' || !node.retry) return null;
  const parent = scenario.nodes.find((item) => item.kind === 'choice' && item.choices.some((choice) => choice.nextId === node.id));
  return parent ? { ...attempt, nodeId: parent.id } : null;
}

export function completeSafeAction(attempt: Attempt, scenario: Scenario, now = Date.now()): Attempt | null {
  if (attempt.status !== 'in_progress' || attempt.scenarioId !== scenario.id || attempt.scenarioVersion !== scenario.version) return null;
  const node = getNode(scenario, attempt.nodeId);
  if (node?.kind !== 'safeAction') return null;
  const event: DecisionEvent = {
    id: `${attempt.id}:${node.id}:safe_action`, nodeId: node.id, kind: 'safe_action', skills: node.skills, at: now,
  };
  if (attempt.events.some((item) => item.id === event.id)) return null;
  const next = withEvent({ ...attempt, nodeId: node.nextId }, event);
  const nextNode = getNode(scenario, node.nextId);
  if (nextNode?.kind === 'summary') return { ...next, status: 'completed', completedAt: now };
  return next;
}

export function abandonAttempt(attempt: Attempt, now = Date.now(), exitReason: 'left' | 'skipped' | 'replaced' = 'left'): Attempt {
  if (attempt.status !== 'in_progress') return attempt;
  return {
    ...attempt, status: 'abandoned', exitReason,
    events: [...attempt.events, {
      id: `${attempt.id}:${attempt.nodeId}:skip`, nodeId: attempt.nodeId, kind: 'skip', skills: [], at: now,
    }],
  };
}

export function currentChoiceFeedback(attempt: Attempt, scenario: Scenario) {
  const node = getNode(scenario, attempt.nodeId);
  if (node?.kind !== 'feedback') return null;
  return { node, choice: getChoice(scenario, scenario.nodes.find((item) => item.kind === 'choice' && item.choices.some((choice) => choice.nextId === node.id))?.id ?? '', node.choiceId) };
}
