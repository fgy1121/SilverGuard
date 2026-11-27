import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, LogOut, RotateCcw, ShieldCheck } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../app/useApp';
import { getNode, getScenario } from '../content/scenarios';
import { currentChoiceFeedback } from '../core/training/engine';
import { getAttemptChoices, getSkillPresentation, getSkillStates, recommendFamilyScenario, recommendScenario } from '../core/review/review';
import { Page } from '../components/Page';
import { Modal } from '../components/Modal';
import { SimulationBadge } from '../components/SimulationBadge';
import { SpeechButton } from '../components/SpeechButton';
import { ScenarioLink } from '../components/ScenarioLink';
import { SafeActionSimulator } from '../components/SafeActionSimulator';
import { SKILL_LABELS } from '../content/skills';
import { SOURCES } from '../content/sources';
import type { Scenario, TrainingNode } from '../core/types';

function decisionPosition(scenario: Scenario, node: TrainingNode) {
  const prompts = scenario.nodes.filter((item) => item.kind === 'choice');
  let promptId = node.kind === 'choice' ? node.id : '';
  if (node.kind === 'feedback') {
    promptId = scenario.nodes.find((item) => item.kind === 'choice' && item.choices.some((choice) => choice.nextId === node.id))?.id ?? '';
  }
  if (node.kind === 'safeAction') {
    const feedback = scenario.nodes.find((item) => item.kind === 'feedback' && item.safeActionId === node.id);
    promptId = scenario.nodes.find((item) => item.kind === 'choice' && item.choices.some((choice) => choice.nextId === feedback?.id))?.id ?? '';
  }
  const index = prompts.findIndex((item) => item.id === promptId);
  return { current: node.kind === 'summary' ? prompts.length : Math.max(index + 1, 1), total: prompts.length };
}

export function PracticePage() {
  const { scenarioId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const app = useApp();
  const scenario = getScenario(scenarioId);
  const startRequested = useRef('');
  const skipRequested = useRef(false);
  const decisionHeading = useRef<HTMLHeadingElement>(null);
  const exitButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [familyAcknowledged, setFamilyAcknowledged] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'exit' | 'skip' | 'version' | 'switch' | null>(null);

  const latestCompleted = useMemo(() => app.attempts.filter((attempt) => attempt.scenarioId === scenarioId && attempt.status === 'completed').sort((a, b) => b.startedAt - a.startedAt)[0], [app.attempts, scenarioId]);
  const activeMatches = Boolean(app.activeAttempt && app.activeAttempt.scenarioId === scenarioId);
  const activeOther = Boolean(app.activeAttempt && !activeMatches);
  const restartRequested = searchParams.get('new') === '1';
  const attempt = activeMatches ? app.activeAttempt : restartRequested ? null : latestCompleted ?? null;
  const versionMismatch = Boolean(attempt && scenario && (!attempt.scenarioSnapshot || attempt.scenarioVersion !== scenario.version));
  const startKey = `${scenarioId}:${restartRequested}`;

  useEffect(() => { skipRequested.current = false; }, [scenarioId]);

  useEffect(() => {
    if (!scenario || attempt || versionMismatch || activeOther || busy || skipRequested.current || startRequested.current === startKey) return;
    startRequested.current = startKey;
    setBusy(true);
    app.startScenario(scenario.id).then(() => {
      startRequested.current = '';
      setSearchParams({}, { replace: true });
    }).catch(() => {
      setError('暂时无法开始这个练习，请返回情景库再试。');
    }).finally(() => setBusy(false));
  }, [app, activeOther, attempt, busy, restartRequested, scenario, versionMismatch, setSearchParams, startKey]);

  useEffect(() => {
    if (attempt?.status === 'in_progress') decisionHeading.current?.focus();
  }, [attempt?.nodeId, attempt?.status]);

  if (!scenario) return <Page title="找不到这个情景"><Link className="button" to="/scenarios">返回情景库</Link></Page>;
  if (activeOther) return <Page title="当前还有未完成的练习"><div className="card"><p>你正在“{getScenario(app.activeAttempt!.scenarioId)?.title ?? app.activeAttempt!.scenarioId}”。开始新情景前，请选择继续当前练习，或确认放弃并换练。</p><div className="choice-actions"><Link className="button button-primary" to={`/practice/${app.activeAttempt!.scenarioId}`}>继续当前练习</Link><button className="button button-danger" type="button" disabled={busy} onClick={() => { setError(''); setDialog('switch'); }}>放弃并开始新练习</button><Link className="button button-secondary" to="/scenarios">返回情景库</Link></div>{error && <p className="error-text" role="alert">{error}</p>}</div>{dialog === 'switch' && <Modal title="放弃当前练习并换练？" onClose={() => setDialog(null)}><p>旧练习会标为“已换练”，不会记为完成；记录仍会保留。</p><button className="button button-primary" type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); void app.startScenario(scenario.id).then(() => { setDialog(null); setSearchParams({}, { replace: true }); }).catch(() => setError('换练没有成功，当前练习保持不变。')).finally(() => setBusy(false)); }}>确认换练</button><button className="button button-secondary" type="button" disabled={busy} onClick={() => setDialog(null)}>继续当前练习</button></Modal>}</Page>;
  if (versionMismatch) return <Page title="练习内容已更新"><div className="card"><p>这个情景已更新。旧记录会保留，但需要重新开始，不能假装旧答案符合新内容。</p>{error && <p className="error-text" role="alert">{error}</p>}<button className="button button-primary" type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); void app.startScenario(scenario.id, { restart: true }).then(() => setSearchParams({}, { replace: true })).catch(() => setError('重新开始没有成功，旧记录保持不变。请返回情景库后再试。')).finally(() => setBusy(false)); }}>重新开始</button><Link className="button button-secondary" to="/scenarios">返回情景库</Link></div></Page>;
  if (activeMatches && restartRequested) return <Page title="重新开始这个情景？"><div className="card"><p>当前练习还没有完成。重新开始会保留旧记录并标为“已换练”，不会覆盖第一次选择。</p><div className="choice-actions"><button className="button button-primary" type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); void app.startScenario(scenario.id, { restart: true }).then(() => setSearchParams({}, { replace: true })).catch(() => setError('重新开始没有成功，当前进度保持不变。')).finally(() => setBusy(false)); }}>确认重新开始</button><button className="button button-secondary" type="button" disabled={busy} onClick={() => setSearchParams({}, { replace: true })}>继续当前进度</button><Link className="button button-quiet" to="/scenarios">返回情景库</Link></div>{error && <p className="error-text" role="alert">{error}</p>}</div></Page>;
  if (!attempt) return <Page title={scenario.title}><section className="card"><p role="status">{busy ? '正在准备练习…' : '这个情景还没有开始。你可以在这里开始，或返回情景库。'}</p>{error && <p className="error-text" role="alert">{error}</p>}<div className="choice-actions"><button className="button button-primary" type="button" disabled={busy} onClick={() => { startRequested.current = ''; setBusy(true); setError(''); void app.startScenario(scenario.id).then(() => setSearchParams({}, { replace: true })).catch(() => setError('暂时无法开始这个练习，请返回情景库再试。')).finally(() => setBusy(false)); }}>开始练习</button><Link className="button button-secondary" to="/scenarios">返回情景库</Link></div></section></Page>;
  if (attempt.status === 'in_progress' && attempt.mode === 'family' && familyAcknowledged !== attempt.id) return <Page title="家庭陪练开始前" actions={<SimulationBadge />}><section className="card family-briefing"><h2>先让长辈自己做选择</h2><p>本次为家庭陪练，不计入独立练习统计，也不记录家属姓名或其他个人信息。</p><ul><li>每题先由长辈阅读并选择，家属暂时不提示答案。</li><li>选择后一起说说理由，比较不同做法可能带来的风险。</li><li>遇到不确定的问题，一起练习暂停、核实和求助。</li></ul><button className="button button-primary" type="button" onClick={() => setFamilyAcknowledged(attempt.id)}>明白，开始家庭陪练</button></section></Page>;

  const node = getNode(scenario, attempt.nodeId);
  if (!node) return <Page title="无法恢复这个练习"><p>记录中的题目不存在。请重新开始，旧记录会保留。</p><ScenarioLink className="button" to={`/practice/${scenario.id}?new=1`} scenarioId={scenario.id}>重新开始</ScenarioLink></Page>;

  if (attempt.status === 'completed') {
    const states = getSkillStates(app.attempts);
    const choices = getAttemptChoices(attempt);
    const first = choices.filter((item, index) => choices.findIndex((other) => other.event.nodeId === item.event.nodeId) === index);
    const corrections = choices.length - first.length;
    const skills = [...new Set(attempt.events.flatMap((event) => event.skills))];
    const completedActions = attempt.events.filter((event) => event.kind === 'safe_action').flatMap((event) => {
      const actionNode = attempt.scenarioSnapshot?.nodes.find((item) => item.id === event.nodeId);
      return actionNode?.kind === 'safeAction' ? [actionNode.actionLabel] : [];
    });
    const recommendation = app.preferences.familyMode ? recommendFamilyScenario(app.attempts) : recommendScenario(app.attempts);
    const isFamilyAttempt = attempt.mode === 'family';
    const text = `${scenario.title}。${isFamilyAttempt ? '家庭陪练' : '练习'}完成。${isFamilyAttempt ? `本次完成了 ${completedActions.length} 个模拟安全动作。` : skills.map((skill) => SKILL_LABELS[skill]).join('。') + '。'}你可以再练一次，或查看学习记录。`;
    return <Page title="这次练习完成了">
      <div className="completion card">
        <CheckCircle2 aria-hidden="true" />
        <h2>{isFamilyAttempt ? '你一起完成了模拟安全动作' : '你亲自完成了模拟安全动作'}</h2>
        <p>{isFamilyAttempt ? '这是本次家庭陪练的操作记录，不计入独立技能证据，也不是防骗能力评分。' : '这是你的真实操作记录，不是防骗能力评分。'}</p>
        <SpeechButton text={text} rate={app.preferences.speechRate} />
      </div>
      <section className="card" aria-labelledby="summary-skills"><h2 id="summary-skills">本次练习</h2>
        <ul className="summary-list">{skills.map((skill) => <li key={skill}><ShieldCheck aria-hidden="true" /><span>{SKILL_LABELS[skill]}<small>{isFamilyAttempt ? '本次家庭陪练已练习 · 不计入独立技能证据' : getSkillPresentation(states[skill]).label}</small></span></li>)}</ul>
        <div className="first-result"><h3>第一次选择</h3>{first.map((item) => <p key={item.event.id}>{item.label} <span className={`safety-text safety-${item.event.safety}`}>{item.event.safety === 'needs_review' ? '需要调整' : item.event.safety === 'uncertain' ? '暂停并求助' : '保护性选择'}</span></p>)}</div>
        <p className="helper-text">{corrections > 0 ? `另有 ${corrections} 次纠正选择，已单独保留，没有覆盖第一次结果。` : '本次没有需要纠正的选择。'}</p>
      </section>
      <section className="card review-suggestion" aria-labelledby="next-title"><h2 id="next-title">接下来</h2><p>{recommendation.reason}</p><ScenarioLink className="button button-primary" to={`/practice/${recommendation.scenario.id}?new=1`} scenarioId={recommendation.scenario.id}>再练：{recommendation.scenario.title}<ArrowRight aria-hidden="true" /></ScenarioLink><Link className="button button-secondary" to="/review">查看学习成长</Link>{app.preferences.familyMode && <p className="helper-text">当前为家庭陪练模式。如需独立验证，请先到<Link to="/settings">使用设置</Link>关闭“家庭陪练模式”。</p>}</section>
      {isFamilyAttempt && <section className="card family-summary" aria-labelledby="family-summary-title"><h2 id="family-summary-title">家庭陪练小结</h2><p>本次涉及 {skills.length} 项安全技能，完成 {completedActions.length} 个模拟安全动作，保留 {corrections} 次纠正选择。家庭陪练不计入独立练习统计。</p><h3>本次实际完成的模拟安全动作</h3><ul>{completedActions.map((action) => <li key={action}>{action}</li>)}</ul><h3>可以一起聊聊</h3><ul><li>刚才哪一步最容易犹豫？为什么？</li><li>如果换成真实情况，第一步会先做什么？</li><li>遇到不确定时，可以找谁、通过什么渠道核实？</li></ul></section>}
    </Page>;
  }

  if (node.kind === 'summary') return <Page title="还未完成必要动作"><div className="card"><p>这条记录停在完成页，但没有完成状态。为避免误记，请重新开始；旧记录会保留。</p><ScenarioLink className="button button-primary" to={`/practice/${scenario.id}?new=1`} scenarioId={scenario.id}>重新开始</ScenarioLink></div></Page>;

  const position = decisionPosition(scenario, node);
  const completedDecisions = Math.min(attempt.events.filter((event) => event.kind === 'safe_action').length, position.total);
  const feedback = currentChoiceFeedback(attempt, scenario);
  const readText = `${scenario.title}。${node.text}${feedback ? feedback.choice?.feedback : ''}${node.kind === 'choice' ? node.choices.map((item) => item.label).join('，') : ''}`;

  const choose = async (choiceId: string) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await app.choose(choiceId); }
    catch { setError('这次选择没有保存成功。请再试一次。'); }
    finally { setBusy(false); }
  };

  return <Page title={scenario.title} actions={<SimulationBadge />}>
    <div className="practice-topline"><Link to="/scenarios" className="text-link"><ArrowLeft aria-hidden="true" /> 返回情景库</Link><span>第 {position.current} / {position.total} 个决策</span></div>
    <div className="progress" role="progressbar" aria-label="已完成的安全动作轮次" aria-valuemin={0} aria-valuemax={position.total} aria-valuenow={completedDecisions}><span style={{ width: `${completedDecisions / position.total * 100}%` }} /></div>
    <section className="practice-card card" aria-labelledby="decision-title">
      <SpeechButton text={readText} rate={app.preferences.speechRate} />
      <h2 id="decision-title" ref={decisionHeading} tabIndex={-1}>{node.kind === 'choice' ? '你会怎么做？' : node.kind === 'feedback' ? '先停一下，看看为什么' : '亲自完成安全动作'}</h2>
      <p className="scenario-prompt">{node.kind === 'feedback' ? feedback?.choice?.feedback : node.text}</p>
      {node.kind === 'choice' && <div className="choices">{node.choices.map((item) => <button key={item.id} className="choice-button" type="button" disabled={busy} onClick={() => void choose(item.id)}><span>{item.label}</span><ArrowRight aria-hidden="true" /></button>)}</div>}
      {node.kind === 'feedback' && <div className={`feedback feedback-${feedback?.choice?.safety}`} aria-live="polite">
        <p className="feedback-label">{feedback?.choice?.safety === 'needs_review' ? <><CircleAlert aria-hidden="true" /> 这个选择需要调整</> : feedback?.choice?.safety === 'uncertain' ? <><ShieldCheck aria-hidden="true" /> 暂停是合理的安全行为</> : <><CheckCircle2 aria-hidden="true" /> 这是保护性选择</>}</p>
        <div className="feedback-actions">{node.retry ? <button className="button button-primary" type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); void app.retry().catch(() => setError('再次尝试没有保存成功，请确认后再试。')).finally(() => setBusy(false)); }}><RotateCcw aria-hidden="true" /> 再试一次</button> : <button className="button button-primary" type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); void app.advanceToSafeAction().catch(() => setError('继续没有保存成功，请确认后再试。')).finally(() => setBusy(false)); }}>继续安全动作 <ArrowRight aria-hidden="true" /></button>}<button className="button button-quiet" type="button" onClick={() => setDialog('skip')}>跳过练习</button></div>
        {attempt.mode === 'family' && <div className="family-discussion"><h3>家庭讨论要点</h3><ul><li>先听长辈说说为什么这样选。</li><li>一起找出“暂停、拒绝、核实、求助”分别对应哪一步。</li><li>不责备选错的人，重点讨论下一步怎样更安全。</li></ul></div>}
      </div>}
      {node.kind === 'safeAction' && <div className="safe-action-area"><SafeActionSimulator key={node.id} node={node} attemptId={attempt.id} disabled={busy} onComplete={() => { setBusy(true); setError(''); void app.performSafeAction().catch(() => setError('安全动作没有保存成功，请再试一次。')).finally(() => setBusy(false)); }} /><p className="helper-text">只有你亲自确认全部模拟动作，才会记录完成。</p></div>}
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="simulation-footnote">这只是模拟。不会发送消息、拨打电话、请求屏幕共享、打开链接或发生交易。</p>
    </section>
    <div className="practice-links"><button ref={exitButton} className="text-link" type="button" onClick={() => setDialog('exit')}><LogOut aria-hidden="true" /> 退出并保留进度</button><Link className="text-link" to="/help">我真的遇到可疑情况</Link></div>
    <p className="helper-text">内容版本 v{scenario.version} · 来源：{scenario.sourceIds.map((id) => SOURCES.find((source) => source.id === id)?.organization.split('／')[0]).join('、')}</p>
    {dialog === 'exit' && <Modal title="退出这次练习？" onClose={() => setDialog(null)} restoreFocusTo={exitButton}><p>现在退出不会记为完成。进度会保留，你可以从首页继续。</p><button className="button button-primary" type="button" onClick={() => navigate('/')}>退出并保留进度</button><button className="button button-secondary" type="button" onClick={() => setDialog(null)}>继续练习</button></Modal>}
    {dialog === 'skip' && <Modal title="跳过这个练习？" onClose={() => setDialog(null)}><p>跳过不算完成，也不会记为掌握。你仍可以选择返回继续。</p><button className="button button-primary" type="button" disabled={busy} onClick={() => { skipRequested.current = true; setDialog(null); setSearchParams({}, { replace: true }); setBusy(true); setError(''); void app.skip().then(() => navigate('/review')).catch(() => { skipRequested.current = false; setError('跳过没有保存成功，请返回继续。'); }).finally(() => setBusy(false)); }}>确认跳过</button><button className="button button-secondary" type="button" onClick={() => setDialog(null)}>返回继续</button></Modal>}
  </Page>;
}
