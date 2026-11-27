import { ArrowRight, BookOpenCheck, CircleAlert, RotateCcw } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Page } from '../components/Page';
import { useApp } from '../app/useApp';
import { getAttemptChoices, getScenarioStatus, getSkillStates, recommendScenario, type SkillStatus } from '../core/review/review';
import { SKILL_IDS } from '../core/types';
import { getScenario } from '../content/scenarios';

const statusLabels: Record<SkillStatus, string> = {
  unpracticed: '未练习', review: '建议复习', practiced: '已练习', multi_scenario: '两个情景已练习',
};

export function ReviewPage() {
  const { attempts } = useApp();
  const location = useLocation();
  const states = getSkillStates(attempts);
  const recommendation = recommendScenario(attempts);
  const completed = attempts.filter((attempt) => attempt.status === 'completed');
  const reviewSkills = SKILL_IDS.filter((skill) => states[skill].status === 'review');
  const history = [...attempts].filter((attempt) => attempt.status !== 'in_progress').sort((a, b) => b.startedAt - a.startedAt);
  return <Page title="我的学习">
    {(location.state as { notice?: string } | null)?.notice && <p className="notice" role="status">{(location.state as { notice: string }).notice}</p>}
    <section className="record-summary card" aria-labelledby="record-title"><div><BookOpenCheck aria-hidden="true" /><strong>{completed.length}</strong><span>个情景已完成</span></div><div><CircleAlert aria-hidden="true" /><strong>{reviewSkills.length}</strong><span>项技能建议复习</span></div><p>只统计当前浏览器的真实操作。纠正记录不会覆盖第一次选择。</p></section>
    {!attempts.length ? <section className="card empty-state"><h2>还没有练习记录</h2><p>先完成一个情景，这里会显示你的第一次选择、纠正和完成情况。</p><Link className="button button-primary" to="/practice/S01?new=1">开始第一个练习 <ArrowRight aria-hidden="true" /></Link></section> : <>
      <section aria-labelledby="skills-title"><h2 id="skills-title">技能练习情况</h2><div className="skill-state-list">{SKILL_IDS.map((skill) => <article className={`skill-state skill-${states[skill].status}`} key={skill}><div><h3>{states[skill].label}</h3><p>{statusLabels[states[skill].status]}</p></div><span>{states[skill].evidenceScenarioIds.length} 个情景的独立正确记录</span></article>)}</div><p className="helper-text">“两个情景已练习”仅代表本站练习表现，不是真实反诈能力认证。</p></section>
      <section className="review-recommendation card" aria-labelledby="recommend-title"><RotateCcw aria-hidden="true" /><div><h2 id="recommend-title">针对性复习</h2><p>{recommendation.reason}</p><Link className="button button-primary" to={`/practice/${recommendation.scenario.id}?new=1`}>开始：{recommendation.scenario.title}<ArrowRight aria-hidden="true" /></Link></div></section>
      <section aria-labelledby="history-title"><h2 id="history-title">练习记录</h2><div className="history-list">{history.map((attempt) => {
        const scenario = getScenario(attempt.scenarioId);
        const choices = getAttemptChoices(attempt);
        const firstIds = new Set(choices.filter((item, index) => choices.findIndex((other) => other.event.nodeId === item.event.nodeId) === index).map((item) => item.event.id));
        return <details className="history-card card" key={attempt.id}><summary><span><strong>{scenario?.title ?? attempt.scenarioId}</strong><small>{new Date(attempt.startedAt).toLocaleString('zh-CN')} · v{attempt.scenarioVersion}</small></span><span className={`status status-${attempt.status === 'completed' ? 'done' : 'review'}`}>{attempt.status === 'completed' ? '已完成' : attempt.exitReason === 'skipped' ? '已跳过' : '中途退出'}</span></summary><div className="history-detail"><h3>第一次选择</h3><ul>{choices.filter((item) => firstIds.has(item.event.id)).map((item) => <li key={item.event.id}>{item.label}<span className={`safety-text safety-${item.event.safety}`}>{item.event.safety === 'needs_review' ? '需调整' : item.event.safety === 'uncertain' ? '暂停核实' : '保护性'}</span></li>)}</ul>{choices.some((item) => !firstIds.has(item.event.id)) && <><h3>后续纠正</h3><ul>{choices.filter((item) => !firstIds.has(item.event.id)).map((item) => <li key={item.event.id}>{item.label}</li>)}</ul></>}<Link className="text-link" to={`/practice/${attempt.scenarioId}${attempt.status === 'completed' ? '?new=1' : ''}`}>{attempt.status === 'completed' ? '再练一次' : getScenarioStatus(attempt.scenarioId, attempts).label === '待继续' ? '继续练习' : '重新练习'}<ArrowRight aria-hidden="true" /></Link></div></details>;
      })}</div></section>
    </>}
  </Page>;
}
