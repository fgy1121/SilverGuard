import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, LogOut, RotateCcw, ShieldCheck } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../app/useApp';
import { getNode, getScenario } from '../content/scenarios';
import { currentChoiceFeedback } from '../core/training/engine';
import { getAttemptChoices, getSkillStates, recommendScenario } from '../core/review/review';
import { Page } from '../components/Page';
import { Modal } from '../components/Modal';
import { SimulationBadge } from '../components/SimulationBadge';
import { SpeechButton } from '../components/SpeechButton';
import { SKILL_LABELS } from '../content/skills';
import { SOURCES } from '../content/sources';

export function PracticePage() {
  const { scenarioId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const app = useApp();
  const scenario = getScenario(scenarioId);
  const startRequested = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'exit' | 'skip' | 'version' | null>(null);

  const latestCompleted = useMemo(() => app.attempts.filter((attempt) => attempt.scenarioId === scenarioId && attempt.status === 'completed').sort((a, b) => b.startedAt - a.startedAt)[0], [app.attempts, scenarioId]);
  const activeMatches = app.activeAttempt?.scenarioId === scenarioId;
  const attempt = activeMatches ? app.activeAttempt : searchParams.get('new') === '1' ? null : latestCompleted ?? null;
  const versionMismatch = activeMatches && scenario ? app.activeAttempt!.scenarioVersion !== scenario.version : false;

  useEffect(() => {
    if (!scenario || attempt || versionMismatch || startRequested.current) return;
    startRequested.current = true;
    setBusy(true);
    app.startScenario(scenario.id).then(() => setSearchParams({}, { replace: true })).catch(() => {
      startRequested.current = false;
      setError('暂时无法开始这个练习，请返回情景库再试。');
    }).finally(() => setBusy(false));
  }, [app, attempt, scenario, versionMismatch, setSearchParams]);

  if (!scenario) return <Page title="找不到这个情景"><Link className="button" to="/scenarios">返回情景库</Link></Page>;
  if (versionMismatch) return <Page title="练习内容已更新"><div className="card"><p>这个情景已更新。旧记录会保留，但需要重新开始，不能假装旧答案符合新内容。</p><button className="button button-primary" type="button" onClick={() => { setDialog(null); void app.startScenario(scenario.id).then(() => setSearchParams({}, { replace: true })); }}>重新开始</button></div></Page>;
  if (!attempt) return <Page title={scenario.title}><p role="status">{busy ? '正在准备练习…' : error}</p>{error && <Link to="/scenarios" className="button">返回情景库</Link>}</Page>;

  const node = getNode(scenario, attempt.nodeId);
  if (!node) return <Page title="无法恢复这个练习"><p>记录中的题目不存在。请重新开始，旧记录会保留。</p><Link className="button" to={`/practice/${scenario.id}?new=1`}>重新开始</Link></Page>;

  if (attempt.status === 'completed' || node.kind === 'summary') {
    const states = getSkillStates(app.attempts);
    const choices = getAttemptChoices(attempt);
    const first = choices.filter((item, index) => choices.findIndex((other) => other.event.nodeId === item.event.nodeId) === index);
    const corrections = choices.length - first.length;
    const skills = [...new Set(attempt.events.flatMap((event) => event.skills))];
    const recommendation = recommendScenario(app.attempts);
    const text = `${scenario.title}。练习完成。${skills.map((skill) => SKILL_LABELS[skill]).join('。')}。你可以再练一次，或查看学习记录。`;
    return <Page title="这次练习完成了">
      <div className="completion card">
        <CheckCircle2 aria-hidden="true" />
        <h2>你亲自完成了模拟安全动作</h2>
        <p>这是你的真实操作记录，不是防骗能力评分。</p>
        <SpeechButton text={text} rate={app.preferences.speechRate} />
      </div>
      <section className="card" aria-labelledby="summary-skills"><h2 id="summary-skills">本次练习</h2>
        <ul className="summary-list">{skills.map((skill) => <li key={skill}><ShieldCheck aria-hidden="true" /><span>{SKILL_LABELS[skill]}<small>{states[skill].status === 'multi_scenario' ? '已在两个不同情景中练习' : states[skill].status === 'review' ? '建议再复习' : '已记录本次安全动作'}</small></span></li>)}</ul>
        <div className="first-result"><h3>第一次选择</h3>{first.map((item) => <p key={item.event.id}>{item.label} <span className={`safety-text safety-${item.event.safety}`}>{item.event.safety === 'needs_review' ? '需要调整' : item.event.safety === 'uncertain' ? '暂停并求助' : '保护性选择'}</span></p>)}</div>
        <p className="helper-text">{corrections > 0 ? `另有 ${corrections} 次纠正选择，已单独保留，没有覆盖第一次结果。` : '本次没有需要纠正的选择。'}</p>
      </section>
      <section className="card review-suggestion" aria-labelledby="next-title"><h2 id="next-title">接下来</h2><p>{recommendation.reason}</p><Link className="button button-primary" to={`/practice/${recommendation.scenario.id}?new=1`}>再练：{recommendation.scenario.title}<ArrowRight aria-hidden="true" /></Link><Link className="button button-secondary" to="/review">查看我的学习</Link></section>
    </Page>;
  }

  const prompts = scenario.nodes.filter((item) => item.kind === 'choice');
  const step = prompts.findIndex((item) => item.id === node.id) + (node.kind === 'choice' ? 1 : 0);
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
    <div className="practice-topline"><Link to="/scenarios" className="text-link"><ArrowLeft aria-hidden="true" /> 返回情景库</Link><span>第 {Math.max(step, 1)} / {prompts.length} 个决策</span></div>
    <div className="progress" role="progressbar" aria-label="练习进度" aria-valuemin={0} aria-valuemax={prompts.length} aria-valuenow={Math.max(step, 0)}><span style={{ width: `${Math.max(step, 0) / prompts.length * 100}%` }} /></div>
    <section className="practice-card card" aria-labelledby="decision-title">
      <SpeechButton text={readText} rate={app.preferences.speechRate} />
      <h2 id="decision-title">{node.kind === 'choice' ? '你会怎么做？' : node.kind === 'feedback' ? '先停一下，看看为什么' : '亲自完成安全动作'}</h2>
      <p className="scenario-prompt">{node.kind === 'feedback' ? feedback?.choice?.feedback : node.text}</p>
      {node.kind === 'choice' && <div className="choices">{node.choices.map((item) => <button key={item.id} className="choice-button" type="button" disabled={busy} onClick={() => void choose(item.id)}><span>{item.label}</span><ArrowRight aria-hidden="true" /></button>)}</div>}
      {node.kind === 'feedback' && <div className={`feedback feedback-${feedback?.choice?.safety}`} aria-live="polite">
        <p className="feedback-label">{feedback?.choice?.safety === 'needs_review' ? <><CircleAlert aria-hidden="true" /> 这个选择需要调整</> : feedback?.choice?.safety === 'uncertain' ? <><ShieldCheck aria-hidden="true" /> 暂停是合理的安全行为</> : <><CheckCircle2 aria-hidden="true" /> 这是保护性选择</>}</p>
        <div className="feedback-actions">{node.retry ? <button className="button button-primary" type="button" disabled={busy} onClick={() => { setBusy(true); void app.retry().finally(() => setBusy(false)); }}><RotateCcw aria-hidden="true" /> 再试一次</button> : <button className="button button-primary" type="button" disabled={busy} onClick={() => { setBusy(true); void app.performSafeAction().finally(() => setBusy(false)); }}>继续安全动作 <ArrowRight aria-hidden="true" /></button>}<button className="button button-quiet" type="button" onClick={() => setDialog('skip')}>跳过练习</button></div>
      </div>}
      {node.kind === 'safeAction' && <div className="safe-action-area"><button className="button button-primary button-hero" type="button" disabled={busy} onClick={() => { setBusy(true); setError(''); void app.performSafeAction().catch(() => setError('安全动作没有保存成功，请再试一次。')).finally(() => setBusy(false)); }}><ShieldCheck aria-hidden="true" /> {node.actionLabel}</button><p className="helper-text">只有你亲自点击，才会记录完成。</p></div>}
      {error && <p className="error-text" role="alert">{error}</p>}
      <p className="simulation-footnote">这只是模拟。不会发送消息、拨打电话、请求屏幕共享、打开链接或发生交易。</p>
    </section>
    <div className="practice-links"><button className="text-link" type="button" onClick={() => setDialog('exit')}><LogOut aria-hidden="true" /> 退出并保留进度</button><Link className="text-link" to="/help">我真的遇到可疑情况</Link></div>
    <p className="helper-text">内容版本 v{scenario.version} · 来源：{scenario.sourceIds.map((id) => SOURCES.find((source) => source.id === id)?.organization.split('／')[0]).join('、')}</p>
    {dialog === 'exit' && <Modal title="退出这次练习？" onClose={() => setDialog(null)}><p>现在退出不会记为完成。进度会保留，你可以从首页继续。</p><button className="button button-primary" type="button" onClick={() => navigate('/')}>退出并保留进度</button><button className="button button-secondary" type="button" onClick={() => setDialog(null)}>继续练习</button></Modal>}
    {dialog === 'skip' && <Modal title="跳过这个练习？" onClose={() => setDialog(null)}><p>跳过不算完成，也不会记为掌握。你仍可以选择返回继续。</p><button className="button button-primary" type="button" onClick={() => { void app.skip().then(() => navigate('/review')); }}>确认跳过</button><button className="button button-secondary" type="button" onClick={() => setDialog(null)}>返回继续</button></Modal>}
  </Page>;
}
