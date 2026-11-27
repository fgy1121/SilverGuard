import { ArrowRight, BookOpenCheck, CircleAlert, Printer, RotateCcw, ShieldCheck, UsersRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { ScenarioLink } from '../components/ScenarioLink';
import { Page } from '../components/Page';
import { useApp } from '../app/useApp';
import { getAttemptChoices, getCorrectionCount, getRecentDailyCompletions, getSkillStates, recommendScenario, type SkillStatus } from '../core/review/review';
import { SKILL_IDS } from '../core/types';
import { SCENARIOS } from '../content/scenarios';

const statusLabels: Record<SkillStatus, string> = {
  unpracticed: '未练习', review: '建议复习', practiced: '已练习', multi_scenario: '两个情景已练习',
};

export function ReviewPage() {
  const { attempts } = useApp();
  const location = useLocation();
  const states = getSkillStates(attempts);
  const recommendation = recommendScenario(attempts);
  const learningAttempts = attempts.filter((attempt) => attempt.mode === 'learning');
  const completed = learningAttempts.filter((attempt) => attempt.status === 'completed');
  const completedScenarios = new Set(completed.map((attempt) => attempt.scenarioId)).size;
  const activeDays = new Set(completed.map((attempt) => {
    const date = new Date(attempt.completedAt ?? attempt.startedAt);
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  })).size;
  const corrections = learningAttempts.reduce((total, attempt) => total + getCorrectionCount(attempt), 0);
  const safeActions = completed.reduce((total, attempt) => total + attempt.events.filter((event) => event.kind === 'safe_action').length, 0);
  const familyCompleted = attempts.filter((attempt) => attempt.mode === 'family' && attempt.status === 'completed').length;
  const daily = getRecentDailyCompletions(attempts);
  const maxDaily = Math.max(1, ...daily.map((item) => item.count));
  const reviewSkills = SKILL_IDS.filter((skill) => states[skill].status === 'review');
  const skillPriority: Record<SkillStatus, number> = { review: 0, unpracticed: 1, practiced: 2, multi_scenario: 3 };
  const orderedSkills = [...SKILL_IDS].sort((a, b) => skillPriority[states[a].status] - skillPriority[states[b].status]);
  const skillReason = (skill: (typeof SKILL_IDS)[number]) => {
    const state = states[skill];
    if (state.status === 'review') return state.currentErrorCount > 0 ? '最近一次练习出现了需要调整的选择，建议再次确认。' : '已有安全动作记录，但还缺少独立正确选择。';
    if (state.status === 'unpracticed') return '还没有独立完成记录，可以先从模拟练习开始。';
    if (state.status === 'practiced') return '已在一个情景中完成，建议换一个情景再次练习。';
    return '已在两个不同情景中完成，可按需继续复习。';
  };
  const skillScenario = (skill: (typeof SKILL_IDS)[number]) => {
    if (states[skill].status === 'review' && recommendation.scenario.skills.includes(skill)) return recommendation.scenario;
    return SCENARIOS.find((scenario) => scenario.skills.includes(skill) && !states[skill].evidenceScenarioIds.includes(scenario.id))
      ?? SCENARIOS.find((scenario) => scenario.skills.includes(skill))!;
  };
  const history = [...attempts].filter((attempt) => attempt.status !== 'in_progress').sort((a, b) => b.startedAt - a.startedAt);
  return <Page title="学习成长">
    {(location.state as { notice?: string } | null)?.notice && <p className="notice" role="status">{(location.state as { notice: string }).notice}</p>}
    <section className="record-summary card" aria-labelledby="record-title"><h2 id="record-title" className="visually-hidden">独立练习概览</h2><div><BookOpenCheck aria-hidden="true" /><strong>{completed.length}</strong><span>次独立练习已完成</span></div><div><BookOpenCheck aria-hidden="true" /><strong>{completedScenarios}</strong><span>个不同情景已完成</span></div><div><CircleAlert aria-hidden="true" /><strong>{reviewSkills.length}</strong><span>项技能建议复习</span></div><p>只统计当前浏览器的真实操作。家庭陪练不计入独立练习，纠正记录不会覆盖第一次选择。</p></section>
    {!attempts.length ? <section className="card empty-state"><h2>还没有练习记录</h2><p>先完成一个情景，这里会显示你的第一次选择、纠正和完成情况。</p><ScenarioLink className="button button-primary" to="/practice/S01?new=1" scenarioId="S01">开始第一个练习 <ArrowRight aria-hidden="true" /></ScenarioLink></section> : <>
      <section className="card growth-card" aria-labelledby="growth-title"><div className="section-heading"><h2 id="growth-title">近 7 天练习</h2><Link className="text-link" to="/action-card"><Printer aria-hidden="true" /> 打印安全行动卡</Link></div><p className="helper-text">这是本机操作记录，不是能力评分，也不代表真实风险已经降低。</p><ol className="growth-chart" aria-label="近 7 天独立练习完成次数">{daily.map((item) => <li key={item.label}><span>{item.label}</span><div className="growth-bar-track" aria-hidden="true"><span style={{ height: `${Math.max(item.count ? 12 : 2, item.count / maxDaily * 100)}%` }} /></div><strong>{item.count} 次</strong></li>)}</ol><div className="growth-facts"><div><strong>{activeDays}</strong><span>天有独立练习</span></div><div><strong>{safeActions}</strong><span>次模拟安全动作</span></div><div><strong>{corrections}</strong><span>次后续纠正</span></div><div><strong>{familyCompleted}</strong><span>次家庭陪练</span></div></div></section>
      <section aria-labelledby="skills-title"><h2 id="skills-title">技能练习情况</h2><div className="skill-state-list">{orderedSkills.map((skill) => <article className={`skill-state skill-${states[skill].status}`} key={skill}><div><h3>{states[skill].label}</h3><p>{statusLabels[states[skill].status]}</p><small>{skillReason(skill)}</small></div><span>{states[skill].evidenceScenarioIds.length} 个情景的独立正确记录</span>{states[skill].status !== 'multi_scenario' && <ScenarioLink className="text-link" to={`/practice/${skillScenario(skill).id}?new=1`} scenarioId={skillScenario(skill).id}>练习这项 <ArrowRight aria-hidden="true" /></ScenarioLink>}</article>)}</div><p className="helper-text">“两个情景已练习”仅代表本站练习表现，不是真实反诈能力认证。</p></section>
      <section className="review-recommendation card" aria-labelledby="recommend-title"><RotateCcw aria-hidden="true" /><div><h2 id="recommend-title">针对性复习</h2><p>{recommendation.reason}</p><ScenarioLink className="button button-primary" to={`/practice/${recommendation.scenario.id}?new=1`} scenarioId={recommendation.scenario.id}>开始：{recommendation.scenario.title}<ArrowRight aria-hidden="true" /></ScenarioLink></div></section>
      {familyCompleted > 0 && <p className="record-strip"><UsersRound aria-hidden="true" /> 已完成 {familyCompleted} 次家庭陪练。陪练记录单独保留，不用于独立技能证据。</p>}
      <section aria-labelledby="history-title"><h2 id="history-title">练习记录</h2><div className="history-list">{history.map((attempt) => {
        const choices = getAttemptChoices(attempt);
        const firstIds = new Set(choices.filter((item, index) => choices.findIndex((other) => other.event.nodeId === item.event.nodeId) === index).map((item) => item.event.id));
        const statusLabel = attempt.status === 'completed' ? '已完成' : attempt.exitReason === 'skipped' ? '已跳过' : attempt.exitReason === 'replaced' ? '已换练' : '未完成';
        return <details className="history-card card" key={attempt.id}><summary><span><strong>{attempt.scenarioSnapshot?.title ?? `${attempt.scenarioId} 历史记录`}</strong><small>{new Date(attempt.startedAt).toLocaleString('zh-CN')} · v{attempt.scenarioVersion} · {attempt.mode === 'family' ? '家庭陪练' : '独立练习'}</small></span><span className={`status status-${attempt.status === 'completed' ? 'done' : 'review'}`}>{statusLabel}</span></summary><div className="history-detail">{!attempt.scenarioSnapshot && <p>这是旧版本记录，原始题目快照不可用。本站不会用新题目重新解释旧答案。</p>}<h3>第一次选择</h3><ul>{choices.filter((item) => firstIds.has(item.event.id)).map((item) => <li key={item.event.id}>{item.label}<span className={`safety-text safety-${item.event.safety}`}>{item.event.safety === 'needs_review' ? '需调整' : item.event.safety === 'uncertain' ? '暂停核实' : '保护性'}</span></li>)}</ul>{choices.some((item) => !firstIds.has(item.event.id)) && <><h3>后续纠正</h3><ul>{choices.filter((item) => !firstIds.has(item.event.id)).map((item) => <li key={item.event.id}>{item.label}</li>)}</ul></>}<ScenarioLink className="text-link" to={`/practice/${attempt.scenarioId}?new=1`} scenarioId={attempt.scenarioId}>{attempt.status === 'completed' ? '再练一次' : '重新练习'}<ArrowRight aria-hidden="true" /></ScenarioLink></div></details>;
      })}</div></section>
      <p className="helper-text"><ShieldCheck aria-hidden="true" /> 所有统计仅来自当前浏览器；不会上传，也不会用来评价真实防骗能力。</p>
    </>}
  </Page>;
}
