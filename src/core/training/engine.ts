import { getChoice, getNode } from '../../content/scenarios';
import type { Attempt, AttemptMode, DecisionEvent, Scenario } from '../types';

export function beginAttempt(
  scenario: Scenario,
  now = Date.now(),
  id: string = crypto.randomUUID(),
  mode: AttemptMode = 'learning',
): Attempt {
  return {
    id, scenarioId: scenario.id, scenarioVersion: scenario.version,
    scenarioSnapshot: structuredClone(scenario), mode,
    status: 'in_progress', nodeId: scenario.startId, revision: 0, stateVersion: 0, events: [], startedAt: now,
  };
}

function withEvent(attempt: Attempt, event: Omit<DecisionEvent, 'id' | 'seq'>): Attempt {
  const seq = attempt.revision + 1;
  return {
    ...attempt,
    revision: seq,
    stateVersion: attempt.stateVersion + 1,
    events: [...attempt.events, { ...event, seq, id: `${attempt.id}:${seq}` }],
  };
}

function matchesScenario(attempt: Attempt, scenario: Scenario) {
  return attempt.scenarioId === scenario.id && attempt.scenarioVersion === scenario.version;
}

export function selectChoice(attempt: Attempt, scenario: Scenario, choiceId: string, now = Date.now()): Attempt | null {
  if (attempt.status !== 'in_progress' || !matchesScenario(attempt, scenario)) return null;
  const node = getNode(scenario, attempt.nodeId);
  const selected = getChoice(scenario, attempt.nodeId, choiceId);
  if (node?.kind !== 'choice' || !selected) return null;
  return withEvent({ ...attempt, nodeId: selected.nextId }, {
    nodeId: attempt.nodeId, choiceId: selected.id, kind: 'choice',
    skills: selected.skills, safety: selected.safety, at: now,
  });
}

export function retryChoice(attempt: Attempt, scenario: Scenario, now = Date.now()): Attempt | null {
  if (attempt.status !== 'in_progress' || !matchesScenario(attempt, scenario)) return null;
  const node = getNode(scenario, attempt.nodeId);
  if (node?.kind !== 'feedback' || !node.retry) return null;
  const parent = scenario.nodes.find((item) => item.kind === 'choice' && item.choices.some((choice) => choice.nextId === node.id));
  if (!parent) return null;
  return withEvent({ ...attempt, nodeId: parent.id }, {
    nodeId: node.id, choiceId: node.choiceId, kind: 'retry', skills: [], at: now,
  });
}

export function advanceToSafeAction(attempt: Attempt, scenario: Scenario): Attempt | null {
  if (attempt.status !== 'in_progress' || !matchesScenario(attempt, scenario)) return null;
  const node = getNode(scenario, attempt.nodeId);
  if (node?.kind !== 'feedback' || node.retry) return null;
  return { ...attempt, nodeId: node.safeActionId, stateVersion: attempt.stateVersion + 1 };
}

function relatedChoiceEventId(attempt: Attempt, scenario: Scenario, safeActionId: string) {
  return [...attempt.events].reverse().find((event) => {
    if (event.kind !== 'choice' || !event.choiceId) return false;
    const node = getNode(scenario, event.nodeId);
    const choice = node?.kind === 'choice' ? node.choices.find((item) => item.id === event.choiceId) : undefined;
    const feedback = choice ? getNode(scenario, choice.nextId) : undefined;
    return feedback?.kind === 'feedback' && feedback.safeActionId === safeActionId;
  })?.id;
}

export function completeSafeAction(attempt: Attempt, scenario: Scenario, now = Date.now()): Attempt | null {
  if (attempt.status !== 'in_progress' || !matchesScenario(attempt, scenario)) return null;
  const node = getNode(scenario, attempt.nodeId);
  if (node?.kind !== 'safeAction') return null;
  const next = withEvent({ ...attempt, nodeId: node.nextId }, {
    nodeId: node.id, kind: 'safe_action', skills: node.skills,
    relatedChoiceEventId: relatedChoiceEventId(attempt, scenario, node.id), at: now,
  });
  const nextNode = getNode(scenario, node.nextId);
  if (nextNode?.kind === 'summary') return { ...next, status: 'completed', completedAt: now };
  return next;
}

export function abandonAttempt(attempt: Attempt, now = Date.now(), exitReason: 'left' | 'skipped' | 'replaced' = 'left'): Attempt {
  if (attempt.status !== 'in_progress') return attempt;
  const abandoned: Attempt = { ...attempt, status: 'abandoned', exitReason, stateVersion: attempt.stateVersion + 1 };
  if (exitReason !== 'skipped') return abandoned;
  return withEvent({ ...abandoned, stateVersion: attempt.stateVersion }, {
    nodeId: attempt.nodeId, kind: 'skip', skills: [], at: now,
  });
}

export function currentChoiceFeedback(attempt: Attempt, scenario: Scenario) {
  const node = getNode(scenario, attempt.nodeId);
  if (node?.kind !== 'feedback') return null;
  return { node, choice: getChoice(scenario, scenario.nodes.find((item) => item.kind === 'choice' && item.choices.some((choice) => choice.nextId === node.id))?.id ?? '', node.choiceId) };
}
