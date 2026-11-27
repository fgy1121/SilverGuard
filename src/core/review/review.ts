import { SCENARIOS } from '../../content/scenarios';
import { SKILL_LABELS } from '../../content/skills';
import { SKILL_IDS, type Attempt, type DecisionEvent, type Scenario, type SkillId } from '../types';

export type SkillStatus = 'unpracticed' | 'review' | 'practiced' | 'multi_scenario';
export interface SkillState {
  status: SkillStatus;
  label: string;
  evidenceScenarioIds: string[];
  reviewCount: number;
  currentErrorCount: number;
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
  attemptOrder: number;
  eventOrder: number;
}

function firstChoices(attempt: Attempt) {
  const choices = new Map<string, DecisionEvent>();
  for (const event of attempt.events) {
    if (event.kind === 'choice' && !choices.has(event.nodeId)) choices.set(event.nodeId, event);
  }
  return choices;
}

function qualifyingEvidence(attempt: Attempt, skill: SkillId, attemptOrder: number): Evidence[] {
  if (attempt.mode !== 'learning' || attempt.status !== 'completed' || !attempt.scenarioSnapshot) return [];
  return [...firstChoices(attempt).values()]
    .filter((event) => event.safety === 'protective' && event.skills.includes(skill))
    .flatMap((choice) => attempt.events
      .filter((event) => event.kind === 'safe_action' && event.relatedChoiceEventId === choice.id && event.skills.includes(skill) && event.seq > choice.seq)
      .map((safeAction) => ({
        scenarioId: attempt.scenarioId,
        at: safeAction.at,
        choiceEventId: choice.id,
        safeActionEventId: safeAction.id,
        attemptOrder,
        eventOrder: safeAction.seq,
      })));
}

function chronological(attempts: Attempt[]) {
  return attempts
    .filter((attempt) => attempt.mode === 'learning')
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
}

export function getSkillStates(attempts: Attempt[]): Record<SkillId, SkillState> {
  const ordered = chronological(attempts);
  return Object.fromEntries(SKILL_IDS.map((skill) => {
    const evidence = ordered.flatMap((attempt, attemptOrder) => qualifyingEvidence(attempt, skill, attemptOrder));
    const errors = ordered.flatMap((attempt, attemptOrder) => attempt.events
      .filter((event) => event.kind === 'choice' && event.safety === 'needs_review' && event.skills.includes(skill))
      .map((event) => ({ at: event.at, scenarioId: attempt.scenarioId, attemptOrder, eventOrder: event.seq })));
    const timeline = [
      ...evidence.map((item) => ({ ...item, type: 'evidence' as const })),
      ...errors.map((item) => ({ ...item, type: 'error' as const })),
    ].sort((a, b) => a.at - b.at || a.attemptOrder - b.attemptOrder || a.eventOrder - b.eventOrder);
    const currentEvidence = new Map<string, Evidence>();
    let currentErrorCount = 0;
    let latestErrorAt: number | undefined;
    let latestErrorScenarioId: string | undefined;
    for (const item of timeline) {
      if (item.type === 'error') {
        currentErrorCount += 1;
        currentEvidence.clear();
        latestErrorAt = item.at;
        latestErrorScenarioId = item.scenarioId;
      } else {
        const previous = currentEvidence.get(item.scenarioId);
        if (!previous || item.eventOrder >= previous.eventOrder) currentEvidence.set(item.scenarioId, item);
        if (currentEvidence.size >= 2) currentErrorCount = 0;
      }
    }
    const evidenceScenarioIds = [...currentEvidence.keys()].sort();
    const hasRecordedSafeAction = ordered.some((attempt) => attempt.status === 'completed'
      && attempt.events.some((event) => event.kind === 'safe_action' && event.skills.includes(skill)));
    let status: SkillStatus = 'unpracticed';
    if ((currentErrorCount > 0 || (hasRecordedSafeAction && evidenceScenarioIds.length === 0)) && evidenceScenarioIds.length < 2) status = 'review';
    else if (evidenceScenarioIds.length >= 2) status = 'multi_scenario';
    else if (evidenceScenarioIds.length === 1) status = 'practiced';
    return [skill, {
      status, label: SKILL_LABELS[skill], evidenceScenarioIds,
      reviewCount: currentErrorCount,
      currentErrorCount,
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
  const primarySkill = relevant[0];
  const candidates = SCENARIOS.flatMap((scenario) => {
    if (!scenario.skills.includes(primarySkill)) return [];
    const matched = relevant.filter((skill) => scenario.skills.includes(skill));
    const needsVerification = states[primarySkill].evidenceScenarioIds.includes(scenario.id) ? 0 : 1;
    const isLatestError = states[primarySkill].currentErrorCount > 0 && states[primarySkill].latestErrorScenarioId === scenario.id;
    return [{
      scenario, matched, needsVerification, isLatestError,
      last: lastPractice.get(scenario.id) ?? 0,
    }];
  }).sort((a, b) => b.needsVerification - a.needsVerification
    || Number(a.isLatestError) - Number(b.isLatestError)
    || b.matched.length - a.matched.length
    || Number(a.scenario.id === latestCompletedId) - Number(b.scenario.id === latestCompletedId)
    || a.last - b.last || a.scenario.id.localeCompare(b.scenario.id));
  if (!candidates.length) {
    const skill = relevant[0];
    const scenario = SCENARIOS.find((item) => item.id === states[skill].latestErrorScenarioId) ?? SCENARIOS[0];
    return { scenario, reason: `针对“${states[skill].label}”暂时没有其他匹配情景，请重新练习当前情景。` };
  }
  const selected = candidates[0];
  const skill = primarySkill;
  const state = states[skill];
  const alreadyEvidenced = state.evidenceScenarioIds.includes(selected.scenario.id);
  const reason = alreadyEvidenced
    ? `针对“${state.label}”再次独立练习，巩固已记录的安全动作。`
    : state.evidenceScenarioIds.length === 1
      ? `“${state.label}”已在另一个情景完成；换一个情景独立验证，才能形成跨情景证据。`
      : `针对“${state.label}”换一个情景再练一次，先独立做出保护性选择。`;
  return { scenario: selected.scenario, reason };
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
