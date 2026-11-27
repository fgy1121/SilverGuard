import { useState } from 'react';
import { ArrowRight, CheckCircle2, HeartHandshake, LockKeyhole, MessageCircleQuestion, Pill, ShieldAlert, WalletCards } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Page } from '../components/Page';
import { SpeechButton } from '../components/SpeechButton';
import { ScenarioLink } from '../components/ScenarioLink';
import { useApp } from '../app/useApp';
import { SCENARIOS } from '../content/scenarios';
import { recommendFamilyScenario, recommendScenario } from '../core/review/review';

const themeIcons = [MessageCircleQuestion, ShieldAlert, WalletCards, Pill];

export function HomePage() {
  const { activeAttempt, attempts, preferences, startScenario, storageMode } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const completedAttempts = attempts.filter((attempt) => attempt.status === 'completed').length;
  const completedScenarios = new Set(attempts.filter((attempt) => attempt.status === 'completed').map((attempt) => attempt.scenarioId)).size;
  const recommendation = preferences.familyMode ? recommendFamilyScenario(attempts) : recommendScenario(attempts);
  const start = async () => {
    setBusy(true); setError('');
    try {
      const attempt = activeAttempt ?? await startScenario(recommendation.scenario.id);
      navigate(`/practice/${attempt.scenarioId}`);
    } catch { setError('暂时无法开始，请再试一次。你的已有记录没有被删除。'); }
    finally { setBusy(false); }
  };
  const readText = `今天，练一练防骗本领。这里是安全练习，不会扣钱，不会联系任何人。${activeAttempt ? '你可以继续上次练习。' : `推荐练习：${recommendation.scenario.title}。`}${preferences.familyMode ? '当前为家庭陪练模式，不计入独立技能证据。' : ''}真实遇到可疑情况时，请查看真实求助指南。`;
  return <Page title="今天，练一练防骗本领">
    <section className="hero card" aria-labelledby="hero-title">
      <div className="hero-copy">
        <span className="safety-label"><LockKeyhole aria-hidden="true" /> 安全模拟 · {storageMode === 'persistent' ? '本机保存' : '临时练习'}</span>
        <h2 id="hero-title">让第一次遇见诈骗，<br />发生在安全的练习里。</h2>
        <p>遇到可疑请求时，练习暂停、拒绝、核实和求助。选错也没关系，可以再次尝试。</p>
        <button className="button button-primary button-hero" type="button" onClick={start} disabled={busy}>
          {busy ? '正在准备…' : activeAttempt ? '继续上次练习' : preferences.familyMode ? '开始家庭陪练' : '开始安全练习'}<ArrowRight aria-hidden="true" />
        </button>
        <div className="home-help-shortcut"><Link className="text-link" to="/help"><HeartHandshake aria-hidden="true" /> 真的遇到可疑情况？查看官方求助说明 <ArrowRight aria-hidden="true" /></Link></div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <p className="helper-text">{activeAttempt ? `正在练习：${SCENARIOS.find((item) => item.id === activeAttempt.scenarioId)?.title}` : recommendation.reason}</p>
      </div>
      <div className="hero-side">
        <SpeechButton text={readText} rate={preferences.speechRate} />
        <div className="privacy-note"><CheckCircle2 aria-hidden="true" /><span>无需注册<br />不拨打真实电话<br />不涉及转账</span></div>
      </div>
    </section>

    {(completedAttempts > 0 || completedScenarios > 0) && <p className="record-strip" role="status">已真实完成 {completedAttempts} 次练习，涉及 {completedScenarios} 个不同情景。记录仅保存在当前浏览器。</p>}

    <section aria-labelledby="themes-title">
      <div className="section-heading"><h2 id="themes-title">常见情景</h2><Link to="/scenarios" className="text-link">查看全部 {SCENARIOS.length} 个 <ArrowRight aria-hidden="true" /></Link></div>
      <div className="theme-grid">
        {SCENARIOS.slice(0, 4).map((scenario, index) => {
          const Icon = themeIcons[index];
          return <ScenarioLink className="theme-card card" to={`/practice/${scenario.id}?new=1`} scenarioId={scenario.id} key={scenario.id}>
            <Icon aria-hidden="true" /><span>{scenario.theme}</span><small>{scenario.title}</small><ArrowRight aria-hidden="true" />
          </ScenarioLink>;
        })}
      </div>
    </section>

    <section className="real-help-card card" aria-labelledby="urgent-title">
      <HeartHandshake aria-hidden="true" />
      <div><h2 id="urgent-title">现在真的遇到可疑情况？</h2><p>先停止转账和提供敏感信息。这里提供真实官方求助说明，不会继续模拟。</p></div>
      <Link className="button button-help" to="/help">查看真实求助指南 <ArrowRight aria-hidden="true" /></Link>
    </section>
    <p className="disclaimer">独立公益教育作品，非公安或政府官方产品；不提供真实诈骗鉴定、报警或安全保障。</p>
  </Page>;
}
