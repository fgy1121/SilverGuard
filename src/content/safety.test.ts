import { describe, expect, it } from 'vitest';
import { SCENARIOS } from './scenarios';
import { SOURCES } from './sources';

describe('U13 content safety', () => {
  it('contains no actionable URLs, phone links, credentials, or real brand imitation in scenarios', () => {
    const content = JSON.stringify(SCENARIOS);
    expect(content).not.toMatch(/https?:|tel:|sms:|mailto:|www\.|银行卡号\s*[:：]|验证码\s*[:：]\s*\d|二维码|转账金额/i);
    expect(content).not.toMatch(/抖音|微信|支付宝|工商银行|建设银行|公安来电/);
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

  it('keeps real brand names and case amounts out of displayed source titles', () => {
    for (const source of SOURCES) {
      expect(source.title).not.toMatch(/抖音|微信|支付宝|工商银行|建设银行|\d+\s*万/);
    }
  });

  it('all official links use HTTPS except explicitly recorded HTTP official sites', () => {
    for (const source of SOURCES) {
      if (source.url.startsWith('http:')) expect(['R4', 'R11']).toContain(source.id);
      expect(source.verifiedAt).toBe('2026-11-27');
      expect(source.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
