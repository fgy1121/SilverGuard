import { ArrowRight, Clock3 } from 'lucide-react';
import { Page } from '../components/Page';
import { ScenarioLink } from '../components/ScenarioLink';
import { SimulationBadge } from '../components/SimulationBadge';
import { useApp } from '../app/useApp';
import { SCENARIOS } from '../content/scenarios';
import { getScenarioStatus } from '../core/review/review';
import { SKILL_LABELS } from '../content/skills';

export function ScenariosPage() {
  const { attempts } = useApp();
  return <Page title="选择一个安全练习">
    <SimulationBadge />
    <p className="page-intro">每个练习约 2–4 分钟。可以暂停、退出和再次尝试；跳过不算完成。</p>
    <div className="scenario-grid">
      {SCENARIOS.map((scenario) => {
        const status = getScenarioStatus(scenario.id, attempts);
        return <article className="scenario-card card" key={scenario.id}>
          <div className="scenario-meta"><span>{scenario.theme}</span><span className={`status status-${status.tone}`}>{status.label}</span></div>
          <h2>{scenario.title}</h2>
          <p>{scenario.description}</p>
          <ul className="skill-tags" aria-label="练习技能">{scenario.skills.slice(0, 3).map((skill) => <li key={skill}>{SKILL_LABELS[skill]}</li>)}</ul>
          <div className="scenario-footer"><span><Clock3 aria-hidden="true" /> 约 2–4 分钟 · v{scenario.version}</span><ScenarioLink className="button button-secondary" to={`/practice/${scenario.id}?new=1`} scenarioId={scenario.id}>开始练习 <ArrowRight aria-hidden="true" /></ScenarioLink></div>
        </article>;
      })}
    </div>
    <p className="helper-text">每个情景都标明内容版本与来源，可在学习页和真实求助页查看。</p>
  </Page>;
}
