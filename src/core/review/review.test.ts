import { describe, expect, it } from 'vitest';
import { SCENARIOS, getNode } from '../../content/scenarios';
import { beginAttempt, completeSafeAction, selectChoice } from '../training/engine';
import { getSkillStates, recommendScenario } from './review';
import type { Attempt, Scenario } from '../types';

function complete(scenario: Scenario, skill = 'protectSecrets', unsafe = false, id = `${scenario.id}-${Math.random()}`): Attempt {
  let attempt = beginAttempt(scenario, Date.now(), id);
  let guard = 0;
  while (attempt.status === 'in_progress' && guard++ < 20) {
    const node = getNode(scenario, attempt.nodeId)!;
    if (node.kind === 'choice') {
      const selected = unsafe && guard === 1
        ? node.choices.find((item) => item.safety === 'needs_review')!
        : node.choices.find((item) => item.safety === 'protective' && item.skills.includes(skill as never)) ?? node.choices.find((item) => item.safety === 'protective') ?? node.choices.find((item) => item.safety === 'uncertain')!;
      attempt = selectChoice(attempt, scenario, selected.id)!;
      if (unsafe && guard === 1) attempt = { ...attempt, nodeId: node.id };
    } else if (node.kind === 'safeAction') attempt = completeSafeAction(attempt, scenario)!;
    else if (node.kind === 'feedback' && !node.retry) attempt = { ...attempt, nodeId: node.safeActionId };
  }
  return attempt;
}

describe('U07/U08 review recommendation', () => {
  it('recommends an entry scenario without fabricating data', () => {
    const states = getSkillStates([]);
    expect(Object.values(states).every((state) => state.status === 'unpracticed')).toBe(true);
    expect(recommendScenario([]).scenario.id).toBe('S01');
  });

  it('matches review skills and uses deterministic ordering', () => {
    const attempts = [complete(SCENARIOS[0], 'protectSecrets', true, 'a'), complete(SCENARIOS[1], 'rejectRemoteAccess', true, 'b')];
    const first = recommendScenario(attempts);
    expect(first.scenario.skills).toContain('protectSecrets');
    expect(recommendScenario([...attempts].reverse()).scenario.id).toBe(first.scenario.id);
    expect(first.reason).toContain('验证码');
  });

  it('does not count repeated scenarios as cross-scenario evidence', () => {
    const attempts = [complete(SCENARIOS[0], 'protectSecrets', false, 'one'), complete(SCENARIOS[0], 'protectSecrets', false, 'two')];
    const state = getSkillStates(attempts).protectSecrets;
    expect(state.status).toBe('practiced');
    expect(state.evidenceScenarioIds).toEqual(['S01']);
  });

  it('requires independent protective evidence in two scenarios', () => {
    const attempts = [complete(SCENARIOS[0], 'protectSecrets', false, 'one'), complete(SCENARIOS[6], 'protectSecrets', false, 'two')];
    expect(getSkillStates(attempts).protectSecrets.status).toBe('multi_scenario');
  });

  it('a new error returns the skill to review', () => {
    const attempts = [complete(SCENARIOS[0], 'protectSecrets', false, 'one'), complete(SCENARIOS[6], 'protectSecrets', false, 'two'), complete(SCENARIOS[0], 'protectSecrets', true, 'three')];
    expect(getSkillStates(attempts).protectSecrets.status).toBe('review');
  });

  it('skipped and abandoned attempts do not count as completion', () => {
    const active = beginAttempt(SCENARIOS[0], 1, 'skip');
    expect(getSkillStates([{ ...active, status: 'abandoned' }]).protectSecrets.status).toBe('unpracticed');
    expect(recommendScenario([{ ...active, status: 'abandoned' }]).scenario.id).toBe('S01');
  });

  it('recommends a scenario different from the latest completion when scores tie', () => {
    const attempts = [complete(SCENARIOS[0], 'verifyIdentity', false, 'one'), complete(SCENARIOS[2], 'verifyIdentity', false, 'two')];
    const recommendation = recommendScenario(attempts);
    expect(recommendation.scenario.id).not.toBe(attempts.at(-1)!.scenarioId);
  });
});

describe('U09 mode isolation', () => {
  it('ignores non-learning history even if old data contains another mode', () => {
    const demo = { ...complete(SCENARIOS[0]), mode: 'demo' } as unknown as Attempt;
    expect(getSkillStates([demo]).protectSecrets.status).toBe('unpracticed');
  });
});
