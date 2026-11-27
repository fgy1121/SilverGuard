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

export function getSkillPresentation(state: SkillState) {
  if (state.currentErrorCount > 0) {
    return { label: '建议复习', reason: '最近一次练习出现了需要调整的选择，建议再次确认。' };
  }
  if (state.evidenceScenarioIds.length >= 2) {
    return { label: '多情景练习通过', reason: '已在两个不同情景中完成，可按需继续复习。' };
  }
  if (state.evidenceScenarioIds.length === 1) {
    return { label: '已练习', reason: '已在一个情景中完成，建议换一个情景再次练习。' };
  }
  if (state.status === 'review') {
    return { label: '已完成安全练习，建议再验证', reason: '暂停、求助等安全动作已经完成；再用独立正确选择验证一次。' };
  }
  return { label: '未练习', reason: '还没有独立完成记录，可以先从模拟练习开始。' };
}

export function recommendScenario(attempts: Attempt[]): { scenario: Scenario; reason: string } {
  const states = getSkillStates(attempts);
  const learningAttempts = attempts.filter((attempt) => attempt.mode === 'learning');
  const completedAttempts = learningAttempts.filter((attempt) => attempt.status === 'completed');
  const completedScenarioIds = new Set(completedAttempts.map((attempt) => attempt.scenarioId));
  const attemptedScenarioIds = new Set(learningAttempts.map((attempt) => attempt.scenarioId));
  const latestCompletedId = completedAttempts.sort((a, b) => b.startedAt - a.startedAt)[0]?.scenarioId;
  const lastPractice = new Map<string, number>();
  for (const attempt of learningAttempts) lastPractice.set(attempt.scenarioId, Math.max(lastPractice.get(attempt.scenarioId) ?? 0, attempt.startedAt));

  const errorSkills = SKILL_IDS.filter((skill) => states[skill].currentErrorCount > 0)
    .sort((a, b) => states[b].reviewCount - states[a].reviewCount
      || (states[b].latestErrorAt ?? 0) - (states[a].latestErrorAt ?? 0)
      || SKILL_IDS.indexOf(a) - SKILL_IDS.indexOf(b));
  const unpracticedSkills = SKILL_IDS.filter((skill) => states[skill].status === 'unpracticed');
  const verificationSkills = SKILL_IDS.filter((skill) => states[skill].evidenceScenarioIds.length < 2
    && states[skill].currentErrorCount === 0 && states[skill].status !== 'unpracticed');
  const targetSkills = errorSkills.length ? errorSkills : unpracticedSkills.length ? unpracticedSkills : verificationSkills;

  if (!targetSkills.length) {
    const scenario = [...SCENARIOS].sort((a, b) => Number(completedScenarioIds.has(a.id)) - Number(completedScenarioIds.has(b.id))
      || (lastPractice.get(a.id) ?? 0) - (lastPractice.get(b.id) ?? 0)
      || Number(a.id === latestCompletedId) - Number(b.id === latestCompletedId)
      || a.id.localeCompare(b.id))[0];
    return { scenario, reason: '七项技能均已获得跨情景证据。换一个情景巩固安全动作，避免只记住单一路径。' };
  }

  const primarySkill = targetSkills[0];
  const candidates = SCENARIOS.flatMap((scenario) => {
    if (!scenario.skills.includes(primarySkill)) return [];
    const matched = targetSkills.filter((skill) => scenario.skills.includes(skill));
    const providesNewEvidence = !states[primarySkill].evidenceScenarioIds.includes(scenario.id);
    const isLatestError = states[primarySkill].currentErrorCount > 0 && states[primarySkill].latestErrorScenarioId === scenario.id;
    return [{
      scenario,
      matchedCount: matched.length,
      providesNewEvidence,
      isLatestError,
      completed: completedScenarioIds.has(scenario.id),
      attempted: attemptedScenarioIds.has(scenario.id),
      last: lastPractice.get(scenario.id) ?? 0,
    }];
  }).sort((a, b) => Number(b.providesNewEvidence) - Number(a.providesNewEvidence)
    || Number(a.isLatestError) - Number(b.isLatestError)
    || b.matchedCount - a.matchedCount
    || Number(a.completed) - Number(b.completed)
    || Number(b.attempted) - Number(a.attempted)
    || a.last - b.last
    || Number(a.scenario.id === latestCompletedId) - Number(b.scenario.id === latestCompletedId)
    || a.scenario.id.localeCompare(b.scenario.id));

  const selected = candidates[0];
  if (!selected) {
    const scenario = SCENARIOS.find((item) => item.id === states[primarySkill].latestErrorScenarioId) ?? SCENARIOS[0];
    return { scenario, reason: `针对“${states[primarySkill].label}”暂时没有其他匹配情景，请重新练习当前情景。` };
  }

  const state = states[primarySkill];
  const reason = state.currentErrorCount > 0
    ? `先处理“${state.label}”的未解决错误：在“${selected.scenario.title}”中重新独立完成保护性选择和安全动作。`
    : state.status === 'unpracticed'
      ? `开始练习“${state.label}”：在“${selected.scenario.title}”中完成第一次独立安全验证。`
      : state.evidenceScenarioIds.length === 0
        ? `“${state.label}”已有安全动作记录，但还缺少独立正确证据；在“${selected.scenario.title}”中再验证一次。`
        : `“${state.label}”已在另一个情景完成；换到“${selected.scenario.title}”形成跨情景证据。`;
  return { scenario: selected.scenario, reason };
}

export function recommendFamilyScenario(attempts: Attempt[]): { scenario: Scenario; reason: string } {
  const familyAttempts = attempts.filter((attempt) => attempt.mode === 'family');
  const completedScenarioIds = new Set(familyAttempts
    .filter((attempt) => attempt.status === 'completed')
    .map((attempt) => attempt.scenarioId));
  const lastPractice = new Map<string, number>();
  for (const attempt of familyAttempts) {
    const at = attempt.completedAt ?? attempt.startedAt;
    lastPractice.set(attempt.scenarioId, Math.max(lastPractice.get(attempt.scenarioId) ?? 0, at));
  }
  const scenario = [...SCENARIOS].sort((a, b) => Number(completedScenarioIds.has(a.id)) - Number(completedScenarioIds.has(b.id))
    || (lastPractice.get(a.id) ?? 0) - (lastPractice.get(b.id) ?? 0)
    || a.id.localeCompare(b.id))[0];
  const reason = completedScenarioIds.size === 0
    ? `家庭陪练从“${scenario.title}”开始：一起练习安全动作，不计入独立技能证据。`
    : completedScenarioIds.size < SCENARIOS.length
      ? `换一个情景共同练习“${scenario.title}”，逐步了解不同可疑请求。家庭陪练不计入独立技能证据。`
      : `九个情景都已共同练习过。这次再练“${scenario.title}”，重温较长时间没有一起练习的内容。`;
  return { scenario, reason };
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
