import { SCENARIOS, getScenario } from '../../content/scenarios';
import { SKILL_LABELS } from '../../content/skills';
import { SKILL_IDS, type Attempt, type Scenario, type SkillId } from '../types';

export type SkillStatus = 'unpracticed' | 'review' | 'practiced' | 'multi_scenario';
export interface SkillState {
  status: SkillStatus;
  label: string;
  evidenceScenarioIds: string[];
  reviewCount: number;
}

function hasSafeAction(attempt: Attempt, skill: SkillId) {
  return attempt.events.some((event) => event.kind === 'safe_action' && event.skills.includes(skill));
}

export function getSkillStates(attempts: Attempt[]): Record<SkillId, SkillState> {
  const completed = attempts.filter((attempt) => attempt.mode === 'learning' && attempt.status === 'completed');
  return Object.fromEntries(SKILL_IDS.map((skill) => {
    const reviewCount = attempts.filter((attempt) => attempt.mode === 'learning').reduce((count, attempt) =>
      count + attempt.events.filter((event) => event.kind === 'choice' && event.safety === 'needs_review' && event.skills.includes(skill)).length, 0);
    const evidenceScenarioIds = [...new Set(completed.filter((attempt) => {
      const firstChoices = new Map<string, Attempt['events'][number]>();
      for (const event of attempt.events) if (event.kind === 'choice' && !firstChoices.has(event.nodeId)) firstChoices.set(event.nodeId, event);
      return [...firstChoices.values()].some((event) => event.safety === 'protective' && event.skills.includes(skill)) && hasSafeAction(attempt, skill);
    }).map((attempt) => attempt.scenarioId))].sort();
    let status: SkillStatus = 'unpracticed';
    if (reviewCount > 0) status = 'review';
    else if (evidenceScenarioIds.length >= 2) status = 'multi_scenario';
    else if (evidenceScenarioIds.length === 1) status = 'practiced';
    else if (completed.some((attempt) => hasSafeAction(attempt, skill))) status = 'review';
    return [skill, { status, label: SKILL_LABELS[skill], evidenceScenarioIds, reviewCount }];
  })) as Record<SkillId, SkillState>;
}

export function recommendScenario(attempts: Attempt[]): { scenario: Scenario; reason: string } {
  const states = getSkillStates(attempts);
  const relevant = SKILL_IDS.filter((skill) => states[skill].status === 'review')
    .sort((a, b) => states[b].reviewCount - states[a].reviewCount || a.localeCompare(b));
  if (!relevant.length) {
    const latestCompleted = attempts.filter((attempt) => attempt.status === 'completed').sort((a, b) => b.startedAt - a.startedAt)[0];
    const unpracticed = SKILL_IDS.filter((skill) => states[skill].status === 'unpracticed');
    const preferred = unpracticed.length ? SCENARIOS.find((scenario) => unpracticed.some((skill) => scenario.skills.includes(skill)))! : SCENARIOS.find((scenario) => scenario.id !== latestCompleted?.scenarioId)!;
    return {
      scenario: preferred,
      reason: latestCompleted ? '换一个情景继续练习，进一步验证安全动作。' : '从敏感信息保护开始，一步一步练习。',
    };
  }
  const latestCompletedId = attempts.filter((attempt) => attempt.status === 'completed').sort((a, b) => b.startedAt - a.startedAt)[0]?.scenarioId;
  const lastPractice = new Map<string, number>();
  for (const attempt of attempts) {
    const previous = lastPractice.get(attempt.scenarioId) ?? 0;
    lastPractice.set(attempt.scenarioId, Math.max(previous, attempt.startedAt));
  }
  const candidates = SCENARIOS.filter((scenario) => relevant.some((skill) => scenario.skills.includes(skill)))
    .map((scenario) => ({
      scenario,
      matches: relevant.filter((skill) => scenario.skills.includes(skill)).length,
      last: lastPractice.get(scenario.id) ?? 0,
    }))
    .sort((a, b) => b.matches - a.matches || Number(a.scenario.id === latestCompletedId) - Number(b.scenario.id === latestCompletedId) || a.last - b.last || a.scenario.id.localeCompare(b.scenario.id));
  const selected = candidates[0]?.scenario ?? SCENARIOS[0];
  return { scenario: selected, reason: `针对“${states[relevant[0]].label}”换一个情景再练一次。` };
}

export function getScenarioStatus(scenarioId: string, attempts: Attempt[]) {
  const related = attempts.filter((attempt) => attempt.scenarioId === scenarioId && attempt.status !== 'in_progress');
  if (!related.length) return { label: '未练习', tone: 'new' as const };
  if (related.some((attempt) => attempt.status === 'completed')) return { label: '已练习', tone: 'done' as const };
  return { label: '待继续', tone: 'review' as const };
}

export function getAttemptChoices(attempt: Attempt) {
  const scenario = getScenario(attempt.scenarioId);
  if (!scenario) return [];
  return attempt.events.filter((event) => event.kind === 'choice').map((event) => {
    const node = scenario.nodes.find((item) => item.id === event.nodeId);
    const choice = node?.kind === 'choice' ? node.choices.find((item) => item.id === event.choiceId) : undefined;
    return { event, label: choice?.label ?? '历史题目', prompt: node?.text ?? '' };
  });
}
