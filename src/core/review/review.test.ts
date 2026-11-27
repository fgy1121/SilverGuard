import { describe, expect, it } from 'vitest';
import { SCENARIOS, getNode } from '../../content/scenarios';
import { advanceToSafeAction, beginAttempt, completeSafeAction, retryChoice, selectChoice } from '../training/engine';
import { getCorrectionCount, getRecentDailyCompletions, getSkillPresentation, getSkillStates, recommendFamilyScenario, recommendScenario } from './review';
import { SKILL_IDS, type Attempt, type Scenario, type SkillId } from '../types';

let testTime = 1_000;
function complete(scenario: Scenario, skill = 'protectSecrets', unsafe = false, id = `${scenario.id}-${Math.random()}`): Attempt {
  const now = () => ++testTime;
  let attempt = beginAttempt(scenario, now(), id);
  let guard = 0;
  let firstErrorHandled = false;
  while (attempt.status === 'in_progress' && guard++ < 20) {
    const node = getNode(scenario, attempt.nodeId)!;
    if (node.kind === 'choice') {
      if (unsafe && !firstErrorHandled) {
        const selected = node.choices.find((item) => item.safety === 'needs_review')!;
        attempt = selectChoice(attempt, scenario, selected.id, now())!;
        const feedback = getNode(scenario, attempt.nodeId)!;
        if (feedback.kind === 'feedback' && feedback.retry) {
          attempt = retryChoice(attempt, scenario, now())!;
          firstErrorHandled = true;
        }
        continue;
      }
      const selected = node.choices.find((item) => item.safety === 'protective' && item.skills.includes(skill as never)) ?? node.choices.find((item) => item.safety === 'protective') ?? node.choices.find((item) => item.safety === 'uncertain')!;
      attempt = selectChoice(attempt, scenario, selected.id, now())!;
    } else if (node.kind === 'safeAction') attempt = completeSafeAction(attempt, scenario, now())!;
    else if (node.kind === 'feedback' && !node.retry) attempt = advanceToSafeAction(attempt, scenario)!;
  }
  return attempt;
}

function completeUncertain(scenario: Scenario, id: string): Attempt {
  const now = () => ++testTime;
  let attempt = beginAttempt(scenario, now(), id);
  let guard = 0;
  while (attempt.status === 'in_progress' && guard++ < 20) {
    const node = getNode(scenario, attempt.nodeId)!;
    if (node.kind === 'choice') {
      const selected = node.choices.find((item) => item.safety === 'uncertain')!;
      attempt = selectChoice(attempt, scenario, selected.id, now())!;
    } else if (node.kind === 'safeAction') attempt = completeSafeAction(attempt, scenario, now())!;
    else if (node.kind === 'feedback' && !node.retry) attempt = advanceToSafeAction(attempt, scenario)!;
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
    expect(first.scenario.skills).toContain('rejectRemoteAccess');
    expect(recommendScenario([...attempts].reverse()).scenario.id).toBe(first.scenario.id);
    expect(first.reason).toContain('屏幕共享');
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

  it('clears review only after independent evidence in two scenarios, then reopens on a new error', () => {
    let attempt = beginAttempt(SCENARIOS[0], 100, 'error');
    attempt = selectChoice(attempt, SCENARIOS[0], 's01-b', 101)!;
    attempt = retryChoice(attempt, SCENARIOS[0], 102)!;
    const node = getNode(SCENARIOS[0], attempt.nodeId)!;
    if (node.kind !== 'choice') throw new Error('expected retry choice');
    attempt = selectChoice(attempt, SCENARIOS[0], node.choices.find((item) => item.safety === 'protective')!.id, 103)!;
    while (attempt.status === 'in_progress') {
      const current = getNode(SCENARIOS[0], attempt.nodeId)!;
      if (current.kind === 'safeAction') attempt = completeSafeAction(attempt, SCENARIOS[0], 104)!;
      else if (current.kind === 'feedback' && !current.retry) attempt = { ...attempt, nodeId: current.safeActionId };
      else if (current.kind === 'choice') {
        const protective = current.choices.find((item) => item.safety === 'protective')!;
        attempt = selectChoice(attempt, SCENARIOS[0], protective.id, 105)!;
      }
    }
    const corrected = getSkillStates([attempt]).protectSecrets;
    expect(corrected.status).toBe('review');
    expect(corrected.evidenceScenarioIds).toEqual([]);

    const firstCross = complete(SCENARIOS[6], 'protectSecrets', false, 'cross-one');
    expect(getSkillStates([attempt, firstCross]).protectSecrets.status).toBe('review');
    const secondCross = complete(SCENARIOS[0], 'protectSecrets', false, 'cross-two');
    const resolved = getSkillStates([attempt, firstCross, secondCross]).protectSecrets;
    expect(resolved.status).toBe('multi_scenario');
    expect(resolved.reviewCount).toBe(0);
    expect(resolved.totalErrorCount).toBe(1);

    const newError = complete(SCENARIOS[0], 'protectSecrets', true, 'new-error');
    expect(getSkillStates([attempt, firstCross, secondCross, newError]).protectSecrets.status).toBe('review');
  });

  it('closes the S01 to S07 recommendation loop without repeating the same evidence', () => {
    const correctedS01 = complete(SCENARIOS[0], 'protectSecrets', true, 'loop-error-s01');
    expect(getSkillStates([correctedS01]).protectSecrets.evidenceScenarioIds).toEqual([]);
    expect(recommendScenario([correctedS01]).scenario.id).toBe('S07');

    const independentS07 = complete(SCENARIOS[6], 'protectSecrets', false, 'loop-independent-s07');
    expect(getSkillStates([correctedS01, independentS07]).protectSecrets.evidenceScenarioIds).toEqual(['S07']);
    expect(recommendScenario([correctedS01, independentS07]).scenario.id).toBe('S01');

    const independentS01 = complete(SCENARIOS[0], 'protectSecrets', false, 'loop-independent-s01');
    expect(getSkillStates([correctedS01, independentS07, independentS01]).protectSecrets).toMatchObject({
      status: 'multi_scenario', evidenceScenarioIds: ['S01', 'S07'], currentErrorCount: 0, totalErrorCount: 1,
    });
  });

  it('moves a new learner through every scenario and reaches cross-scenario evidence for all seven skills', () => {
    const attempts: Attempt[] = [];
    const recommended: string[] = [];
    for (let step = 0; step < 18; step += 1) {
      const recommendation = recommendScenario(attempts);
      recommended.push(recommendation.scenario.id);
      attempts.push(complete(recommendation.scenario, 'protectSecrets', false, `normal-learning-${step}`));
      const states = getSkillStates(attempts);
      if (SKILL_IDS.every((skill) => states[skill].status === 'multi_scenario')
        && new Set(recommended).size === SCENARIOS.length) break;
    }
    expect(recommended).toEqual(['S01', 'S02', 'S04', 'S05', 'S07', 'S09', 'S06', 'S03', 'S08']);
    expect(new Set(recommended)).toEqual(new Set(SCENARIOS.map((scenario) => scenario.id)));
    expect(SKILL_IDS.every((skill) => getSkillStates(attempts)[skill].status === 'multi_scenario')).toBe(true);
    expect(recommendScenario(attempts).reason).toContain('七项技能均已获得跨情景证据');
  });

  it.each(SKILL_IDS)('can complete independent cross-scenario evidence for %s without a recommendation loop', (skill: SkillId) => {
    const errorScenario = SCENARIOS.find((scenario) => scenario.nodes.some((node) => node.kind === 'choice'
      && node.choices.some((choice) => choice.safety === 'needs_review' && choice.skills.includes(skill))));
    const attempts = errorScenario ? [complete(errorScenario, skill, true, `skill-${skill}-error`)] : [];
    for (let step = 0; step < 8; step += 1) {
      if (getSkillStates(attempts)[skill].status === 'multi_scenario') break;
      const recommendation = recommendScenario(attempts);
      attempts.push(complete(recommendation.scenario, skill, false, `skill-${skill}-${step}`));
    }
    expect(getSkillStates(attempts)[skill].status).toBe('multi_scenario');
    expect(getSkillStates(attempts)[skill].evidenceScenarioIds).toHaveLength(2);
  });

  it('does not present snapshotless legacy history as independently verified evidence', () => {
    const legacy = complete(SCENARIOS[0], 'protectSecrets', false, 'legacy-review');
    const snapshotless: Attempt = { ...legacy, scenarioSnapshot: null, legacyRaw: { id: legacy.id } };
    expect(getSkillStates([snapshotless]).protectSecrets.evidenceScenarioIds).toEqual([]);
    expect(getSkillStates([snapshotless]).protectSecrets.status).toBe('review');
  });

  it('distinguishes a reasonable pause from an error and from independent evidence', () => {
    const paused = getSkillStates([completeUncertain(SCENARIOS[0], 'reasonable-pause')]).protectSecrets;
    expect(paused).toMatchObject({ status: 'review', currentErrorCount: 0, evidenceScenarioIds: [] });
    expect(getSkillPresentation(paused)).toEqual({
      label: '已完成安全练习，建议再验证',
      reason: '暂停、求助等安全动作已经完成；再用独立正确选择验证一次。',
    });

    const practiced = getSkillStates([complete(SCENARIOS[0], 'protectSecrets', false, 'one-evidence')]).protectSecrets;
    expect(getSkillPresentation(practiced).label).toBe('已练习');
    const multi = getSkillStates([
      complete(SCENARIOS[0], 'protectSecrets', false, 'multi-one'),
      complete(SCENARIOS[6], 'protectSecrets', false, 'multi-two'),
    ]).protectSecrets;
    expect(getSkillPresentation(multi).label).toBe('多情景练习通过');
    const error = getSkillStates([complete(SCENARIOS[0], 'protectSecrets', true, 'real-error')]).protectSecrets;
    expect(getSkillPresentation(error).label).toBe('建议复习');
  });

  it('does not treat an unrelated safe-action skill label as linked evidence', () => {
    const attempt = complete(SCENARIOS[6], 'verifyIdentity', false, 'linked');
    attempt.events = attempt.events.map((event) => event.kind === 'safe_action' ? { ...event, skills: ['seekHelp'] } : event);
    expect(getSkillStates([attempt]).verifyIdentity.status).toBe('unpracticed');
    expect(getSkillStates([attempt]).seekHelp.status).toBe('review');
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

describe('family practice recommendation', () => {
  it('moves an empty family history through different scenarios without independent evidence', () => {
    const attempts: Attempt[] = [];
    const recommended: string[] = [];
    for (let step = 0; step < SCENARIOS.length; step += 1) {
      const recommendation = recommendFamilyScenario(attempts);
      recommended.push(recommendation.scenario.id);
      const at = 10_000 + step * 1_000;
      attempts.push({ ...complete(recommendation.scenario, 'protectSecrets', false, `family-${step}`), mode: 'family', startedAt: at, completedAt: at + 100 });
    }
    expect(recommended).toEqual(SCENARIOS.map((scenario) => scenario.id));
    expect(new Set(recommended).size).toBe(SCENARIOS.length);
    expect(Object.values(getSkillStates(attempts)).every((state) => state.status === 'unpracticed')).toBe(true);
  });

  it('recommends the oldest jointly practiced scenario after all family scenarios are complete', () => {
    const attempts = SCENARIOS.map((scenario, index) => {
      const at = 20_000 + index * 1_000;
      return { ...complete(scenario, 'protectSecrets', false, `family-complete-${index}`), mode: 'family' as const, startedAt: at, completedAt: at + 100 };
    });
    expect(recommendFamilyScenario(attempts)).toMatchObject({
      scenario: { id: 'S01' },
      reason: expect.stringContaining('九个情景都已共同练习过'),
    });
    expect(recommendScenario(attempts).scenario.id).toBe('S01');
  });

  it('keeps the normal learning recommendation active after switching back from family mode', () => {
    const family = { ...complete(SCENARIOS[0], 'protectSecrets', false, 'family-only'), mode: 'family' as const };
    expect(recommendScenario([family]).scenario.id).toBe('S01');
    const learning = { ...complete(SCENARIOS[0], 'protectSecrets', false, 'learning-one'), startedAt: family.startedAt + 1_000, completedAt: family.startedAt + 1_100 };
    expect(getSkillStates([family, learning]).protectSecrets.status).toBe('practiced');
    expect(recommendScenario([family, learning]).scenario.id).toBe('S02');
    expect(recommendScenario([family, learning]).scenario.id).toBe(recommendScenario([learning]).scenario.id);
  });
});

describe('U09 mode isolation', () => {
  it('ignores non-learning history even if old data contains another mode', () => {
    const demo = { ...complete(SCENARIOS[0]), mode: 'demo' } as unknown as Attempt;
    expect(getSkillStates([demo]).protectSecrets.status).toBe('unpracticed');
  });
});

describe('learning growth summaries', () => {
  it('counts only independent completions on each local calendar day', () => {
    const today = new Date(2026, 10, 27, 12).getTime();
    const yesterday = new Date(2026, 10, 26, 12).getTime();
    const first = { ...complete(SCENARIOS[0]), startedAt: yesterday, completedAt: yesterday };
    const second = { ...complete(SCENARIOS[1]), startedAt: today, completedAt: today };
    const family = { ...complete(SCENARIOS[2]), mode: 'family' as const, startedAt: today, completedAt: today };
    const daily = getRecentDailyCompletions([first, second, family], today);
    expect(daily).toHaveLength(7);
    expect(daily.at(-2)?.count).toBe(1);
    expect(daily.at(-1)?.count).toBe(1);
    expect(daily.reduce((total, item) => total + item.count, 0)).toBe(2);
  });

  it('keeps correction choices separate from first choices', () => {
    expect(getCorrectionCount(complete(SCENARIOS[0], 'protectSecrets', false))).toBe(0);
    expect(getCorrectionCount(complete(SCENARIOS[0], 'protectSecrets', true))).toBe(1);
  });
});
