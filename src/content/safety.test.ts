import { describe, expect, it } from 'vitest';
import { SKILL_IDS, type Scenario, type SkillId } from '../core/types';
import { CONTENT_VERSION, SCENARIOS } from './scenarios';
import { SOURCES } from './sources';

const scenarioText = (scenario: Scenario): string => {
  const nodeText = scenario.nodes.flatMap((node) => {
    if (node.kind === 'choice') return [node.text, ...node.choices.flatMap((choice) => [choice.label, choice.feedback])];
    if (node.kind === 'safeAction') return [node.text, node.actionLabel];
    return [node.text];
  });
  return [scenario.title, scenario.theme, scenario.description, ...nodeText].join('\n');
};

const sourceSupports = (sourceId: string, skill: SkillId) =>
  SOURCES.some((source) => source.id === sourceId && source.supports.includes(skill));

const hasQualifyingFirstChoice = (scenario: Scenario, skill: SkillId): boolean => {
  const firstNode = scenario.nodes.find((node) => node.kind === 'choice');
  if (firstNode?.kind !== 'choice') return false;
  const protectiveChoice = firstNode.choices.find((choice) => choice.safety === 'protective');
  if (!protectiveChoice?.skills.includes(skill)) return false;
  const feedback = scenario.nodes.find((node) => node.kind === 'feedback' && node.choiceId === protectiveChoice.id);
  if (feedback?.kind !== 'feedback') return false;
  const safeAction = scenario.nodes.find((node) => node.kind === 'safeAction' && node.id === feedback.safeActionId);
  return safeAction?.kind === 'safeAction' && safeAction.skills.includes(skill);
};

describe('U13 content safety', () => {
  it('contains no actionable URLs, phone links, credentials, real brands, or amounts in scenario text', () => {
    const content = SCENARIOS.map(scenarioText).join('\n');
    expect(content).not.toMatch(/https?:|tel:|sms:|mailto:|www\.|银行卡号\s*[:：]|验证码\s*[:：]\s*\d|二维码|转账金额/i);
    expect(content).not.toMatch(/抖音|微信|支付宝|淘宝|京东|拼多多|美团|工商银行|建设银行|公安来电/);
    expect(content).not.toMatch(/\d|(?:元|万元|万|块|人民币)\b/);
    expect(content).not.toContain('<input');
    expect(content).not.toContain('<form');
  });

  it('all scenarios declare versions, sources and at least one protective choice', () => {
    for (const scenario of SCENARIOS) {
      expect(scenario.version).toBeGreaterThan(0);
      expect(scenario.sourceIds.length).toBeGreaterThan(0);
      expect(scenario.sourceIds.every((id) => SOURCES.some((source) => source.id === id))).toBe(true);
      expect(scenario.nodes.filter((node) => node.kind === 'choice').every((node) => node.kind === 'choice' && node.choices.some((choice) => choice.safety === 'protective'))).toBe(true);
    }
  });

  it('gives all seven skills at least two qualifying first-choice safe-action paths', () => {
    expect(SKILL_IDS).toHaveLength(7);
    for (const skill of SKILL_IDS) {
      const qualifyingScenarios = SCENARIOS.filter((scenario) => scenario.skills.includes(skill) && hasQualifyingFirstChoice(scenario, skill));
      expect(qualifyingScenarios.length, `${skill} should have at least two qualifying scenarios`).toBeGreaterThanOrEqual(2);
    }
  });

  it('supports every scenario skill with at least one cited source', () => {
    for (const scenario of SCENARIOS) {
      for (const skill of scenario.skills) {
        expect(scenario.sourceIds.some((sourceId) => sourceSupports(sourceId, skill)), `${scenario.id} cites no source supporting ${skill}`).toBe(true);
      }
    }
  });

  it('keeps S09 concise, varied, simulated, and source-covered', () => {
    const scenario = SCENARIOS.find((item) => item.id === 'S09');
    expect(scenario).toBeDefined();
    if (!scenario) return;

    expect(scenario.version).toBeGreaterThan(0);
    expect(scenario.skills).toEqual(expect.arrayContaining(['rejectRemoteAccess', 'seekHelp']));
    expect(scenario.sourceIds).toEqual(expect.arrayContaining(['R1', 'R7']));
    for (const skill of scenario.skills) {
      expect(scenario.sourceIds.some((sourceId) => sourceSupports(sourceId, skill)), `S09 cites no source supporting ${skill}`).toBe(true);
    }

    const decisionNodes = scenario.nodes.filter((node) => node.kind === 'choice');
    expect(decisionNodes.length).toBeGreaterThanOrEqual(1);
    expect(decisionNodes.length).toBeLessThanOrEqual(2);
    const firstNode = scenario.nodes.find((node) => node.id === scenario.startId);
    expect(firstNode?.kind).toBe('choice');
    if (firstNode?.kind === 'choice') {
      expect(firstNode.choices.findIndex((choice) => choice.safety === 'protective')).toBeGreaterThan(0);
    }

    const safeActions = scenario.nodes.filter((node) => node.kind === 'safeAction');
    expect(safeActions.length).toBeGreaterThan(0);
    for (const safeAction of safeActions) {
      expect(safeAction.kind === 'safeAction' && safeAction.text).toContain('模拟');
      expect(safeAction.kind === 'safeAction' && safeAction.actionLabel).toContain('模拟');
      expect(safeAction.skills.every((skill) => scenario.skills.includes(skill))).toBe(true);
    }

    const remoteAccessScenarios = SCENARIOS.filter((item) => item.skills.includes('rejectRemoteAccess'));
    expect(remoteAccessScenarios.map((item) => item.id)).toEqual(expect.arrayContaining(['S02', 'S09']));
    expect(remoteAccessScenarios).toHaveLength(2);
  });

  it('records corrected source metadata without exposing audit-only brand or amount wording', () => {
    const r1 = SOURCES.find((source) => source.id === 'R1');
    expect(r1?.originalTitle).toBe('冒充“抖音客服”诱导屏幕共享，绵阳警方紧急拦截保全群众18万积蓄');
    expect(r1?.title).not.toMatch(/抖音|\d+\s*万/);
    expect(r1?.replacementFor).not.toMatch(/抖音|\d+\s*万/);

    expect(SOURCES.find((source) => source.id === 'R4')?.url).toMatch(/^https:\/\//);
    const r5 = SOURCES.find((source) => source.id === 'R5');
    expect(r5?.url).toBe('https://www.samr.gov.cn/xw/sj/art/2025/art_a5fe6982180c4219b263bbba42bfd77b.html');
    expect(r5?.replacementFor).toBeUndefined();
    expect(SOURCES.find((source) => source.id === 'R7')?.dateLabel).toBe('信息提供日期');
  });

  it('keeps real brand names and case amounts out of displayed source titles and replacement notes', () => {
    for (const source of SOURCES) {
      const displayCopy = `${source.title}\n${source.replacementFor ?? ''}`;
      expect(displayCopy).not.toMatch(/抖音|微信|支付宝|工商银行|建设银行|\d+\s*万/);
    }
  });

  it('all official links use HTTPS except explicitly recorded HTTP official sites', () => {
    for (const source of SOURCES) {
      if (source.url.startsWith('http:')) expect(['R11']).toContain(source.id);
      expect(source.verifiedAt).toBe('2026-11-27');
      expect(source.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('publishes the reviewed content version', () => {
    expect(CONTENT_VERSION).toBe('2026-11-27.2');
  });
});
