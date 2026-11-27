import { SCENARIOS } from '../../content/scenarios';
import { SKILL_LABELS } from '../../content/skills';
import { SKILL_IDS, type Attempt, type DecisionEvent, type Scenario, type SkillId } from '../types';

export type SkillStatus = 'unpracticed' | 'review' | 'practiced' | 'multi_scenario';
export interface SkillState {
  status: SkillStatus;
  label: string;
  evidenceScenarioIds: string[];
  reviewCount: number;
  totalErrorCount: number;
  latestErrorAt?: number;
  latestErrorScenarioId?: string;
  latestEvidenceAt?: number;
}

interface Evidence {
  scenarioId: string;
  at: number;
  choiceEventId: string;
  safeActionEventId: string;
}

function firstChoices(attempt: Attempt) {
  const choices = new Map<string, DecisionEvent>();
  for (const event of attempt.events) {
    if (event.kind === 'choice' && !choices.has(event.nodeId)) choices.set(event.nodeId, event);
  }
  return choices;
}

function qualifyingEvidence(attempt: Attempt, skill: SkillId): Evidence[] {
  if (attempt.mode !== 'learning' || attempt.status !== 'completed') return [];
  return [...firstChoices(attempt).values()]
    .filter((event) => event.safety === 'protective' && event.skills.includes(skill))
    .flatMap((choice) => attempt.events
      .filter((event) => event.kind === 'safe_action' && event.relatedChoiceEventId === choice.id && event.skills.includes(skill) && event.seq > choice.seq)
      .map((safeAction) => ({ scenarioId: attempt.scenarioId, at: safeAction.at, choiceEventId: choice.id, safeActionEventId: safeAction.id })));
}

function chronological(attempts: Attempt[]) {
  return attempts
    .filter((attempt) => attempt.mode === 'learning')
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
}

export function getSkillStates(attempts: Attempt[]): Record<SkillId, SkillState> {
  const ordered = chronological(attempts);
  return Object.fromEntries(SKILL_IDS.map((skill) => {
    const evidence = ordered.flatMap((attempt) => qualifyingEvidence(attempt, skill));
    const errors = ordered.flatMap((attempt) => attempt.events
      .filter((event) => event.kind === 'choice' && event.safety === 'needs_review' && event.skills.includes(skill))
      .map((event) => ({ at: event.at, scenarioId: attempt.scenarioId })));
    const timeline = [
      ...evidence.map((item) => ({ ...item, type: 'evidence' as const })),
      ...errors.map((item) => ({ ...item, type: 'error' as const })),
    ].sort((a, b) => a.at - b.at || (a.type === 'error' ? -1 : 1));
    const currentEvidence = new Map<string, Evidence>();
    let reviewCount = 0;
    let latestErrorAt: number | undefined;
    let latestErrorScenarioId: string | undefined;
    for (const item of timeline) {
      if (item.type === 'error') {
        reviewCount += 1;
        currentEvidence.clear();
        latestErrorAt = item.at;
        latestErrorScenarioId = item.scenarioId;
      } else {
        const previous = currentEvidence.get(item.scenarioId);
        if (!previous || item.at >= previous.at) currentEvidence.set(item.scenarioId, item);
      }
    }
    const evidenceScenarioIds = [...currentEvidence.keys()].sort();
    let status: SkillStatus = 'unpracticed';
    if (reviewCount > 0 && evidenceScenarioIds.length < 2) status = 'review';
    else if (evidenceScenarioIds.length >= 2) status = 'multi_scenario';
    else if (evidenceScenarioIds.length === 1) status = 'practiced';
    else if (ordered.some((attempt) => attempt.status === 'completed' && attempt.events.some((event) => event.kind === 'safe_action' && event.skills.includes(skill)))) status = 'review';
    return [skill, {
      status, label: SKILL_LABELS[skill], evidenceScenarioIds,
      reviewCount: evidenceScenarioIds.length >= 2 ? 0 : reviewCount,
      totalErrorCount: errors.length, latestErrorAt, latestErrorScenarioId,
      latestEvidenceAt: evidence.length ? Math.max(...evidence.map((item) => item.at)) : undefined,
    }];
  })) as Record<SkillId, SkillState>;
}

export function recommendScenario(attempts: Attempt[]): { scenario: Scenario; reason: string } {
  const states = getSkillStates(attempts);
  const learningAttempts = attempts.filter((attempt) => attempt.mode === 'learning');
  const relevant = SKILL_IDS.filter((skill) => states[skill].status === 'review')
    .sort((a, b) => states[b].reviewCount - states[a].reviewCount
      || (states[b].latestErrorAt ?? 0) - (states[a].latestErrorAt ?? 0)
      || SKILL_IDS.indexOf(a) - SKILL_IDS.indexOf(b));
  if (!relevant.length) {
    const latestCompleted = learningAttempts.filter((attempt) => attempt.status === 'completed').sort((a, b) => b.startedAt - a.startedAt)[0];
    const unpracticed = SKILL_IDS.filter((skill) => states[skill].status === 'unpracticed');
    const preferred = SCENARIOS.find((scenario) => unpracticed.some((skill) => scenario.skills.includes(skill)))
      ?? SCENARIOS.find((scenario) => scenario.id !== latestCompleted?.scenarioId)
      ?? SCENARIOS[0];
    return {
      scenario: preferred,
      reason: latestCompleted ? '换一个情景继续练习，进一步验证安全动作。' : '从敏感信息保护开始，一步一步练习。',
    };
  }
  const latestCompletedId = learningAttempts.filter((attempt) => attempt.status === 'completed').sort((a, b) => b.startedAt - a.startedAt)[0]?.scenarioId;
  const lastPractice = new Map<string, number>();
  for (const attempt of learningAttempts) lastPractice.set(attempt.scenarioId, Math.max(lastPractice.get(attempt.scenarioId) ?? 0, attempt.startedAt));
  const candidates = SCENARIOS.flatMap((scenario) => {
    const matched = relevant.filter((skill) => scenario.skills.includes(skill));
    const differentFromError = matched.some((skill) => states[skill].latestErrorScenarioId !== scenario.id);
    return matched.length && differentFromError ? [{
      scenario, matched,
      rank: Math.min(...matched.map((skill) => relevant.indexOf(skill))),
      last: lastPractice.get(scenario.id) ?? 0,
    }] : [];
  }).sort((a, b) => a.rank - b.rank || b.matched.length - a.matched.length
    || Number(a.scenario.id === latestCompletedId) - Number(b.scenario.id === latestCompletedId)
    || a.last - b.last || a.scenario.id.localeCompare(b.scenario.id));
  if (!candidates.length) {
    const skill = relevant[0];
    const scenario = SCENARIOS.find((item) => item.id === states[skill].latestErrorScenarioId) ?? SCENARIOS[0];
    return { scenario, reason: `针对“${states[skill].label}”暂时没有其他匹配情景，请重新练习当前情景。` };
  }
  const selected = candidates[0];
  const skill = selected.matched.sort((a, b) => relevant.indexOf(a) - relevant.indexOf(b))[0];
  return {
    scenario: selected.scenario,
    reason: `针对“${states[skill].label}”换一个情景再练一次。`,
  };
}

export function getScenarioStatus(scenarioId: string, attempts: Attempt[]) {
  if (attempts.some((attempt) => attempt.scenarioId === scenarioId && attempt.status === 'in_progress')) return { label: '练习中', tone: 'active' as const };
  const related = attempts.filter((attempt) => attempt.scenarioId === scenarioId && attempt.status !== 'in_progress');
  if (!related.length) return { label: '未练习', tone: 'new' as const };
  if (related.some((attempt) => attempt.status === 'completed')) return { label: '已练习', tone: 'done' as const };
  if (related.every((attempt) => attempt.exitReason === 'skipped')) return { label: '已跳过', tone: 'review' as const };
  if (related.every((attempt) => attempt.exitReason === 'replaced')) return { label: '已换练', tone: 'review' as const };
  return { label: '未完成', tone: 'review' as const };
}

export function getAttemptChoices(attempt: Attempt) {
  return attempt.events.filter((event) => event.kind === 'choice').map((event) => {
    const scenario = attempt.scenarioSnapshot;
    const node = scenario?.nodes.find((item) => item.id === event.nodeId);
    const choice = node?.kind === 'choice' ? node.choices.find((item) => item.id === event.choiceId) : undefined;
    return { event, label: choice?.label ?? '历史题目', prompt: node?.text ?? '历史版本，原始题目快照不可用' };
  });
}

export function getCorrectionCount(attempt: Attempt) {
  const choices = attempt.events.filter((event) => event.kind === 'choice');
  return choices.length - new Set(choices.map((event) => event.nodeId)).size;
}

export function getRecentDailyCompletions(attempts: Attempt[], now = Date.now(), days = 7) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (days - 1 - index));
    const start = date.getTime();
    const end = new Date(date);
    end.setDate(date.getDate() + 1);
    const count = attempts.filter((attempt) => attempt.mode === 'learning' && attempt.status === 'completed'
      && (attempt.completedAt ?? attempt.startedAt) >= start && (attempt.completedAt ?? attempt.startedAt) < end.getTime()).length;
    return { date, label: `${date.getMonth() + 1}/${date.getDate()}`, count };
  });
}
