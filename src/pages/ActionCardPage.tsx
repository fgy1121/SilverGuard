import { ArrowLeft, Printer, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Page } from '../components/Page';
import { SOURCES } from '../content/sources';

const steps = [
  { title: '停', text: '停止转账，不提供验证码、密码等敏感信息，停止可疑屏幕共享。' },
  { title: '断', text: '结束可疑联系，不再按对方指示操作，不打开不明链接。' },
  { title: '核', text: '用自己查找的官方渠道核实，不采用可疑消息提供的号码或链接。' },
  { title: '助', text: '请可信家人协助。可拨打 96110 防骗咨询；96110 不替代 110 报警。' },
  { title: '急', text: '已经转账或提供敏感信息：立即通过银行或支付平台官方渠道尝试止付、保护账户，保存已有证据，尽快拨打 110 报警。追回难度极大，不能承诺追回。' },
  { title: '医', text: '涉及身体或药品时，咨询正规医疗机构，不轻信“替代治疗”，不擅自停止治疗。' },
];

const sourceNames = ['R3', 'R4', 'R5', 'R6', 'R7', 'R10', 'R11']
  .map((id) => SOURCES.find((source) => source.id === id)?.organization)
  .filter(Boolean)
  .join('；');

export function ActionCardPage() {
  return <Page title="安全行动卡" actions={<span className="safety-label"><ShieldCheck aria-hidden="true" /> 可打印 · A4</span>}>
    <div className="action-card-page">
    <div className="no-print action-card-toolbar"><Link className="text-link" to="/help"><ArrowLeft aria-hidden="true" /> 返回求助指南</Link><button className="button button-primary" type="button" onClick={() => window.print()}><Printer aria-hidden="true" /> 打印安全行动卡</button></div>
    <article className="action-card card print-action-card" aria-labelledby="action-card-title">
      <header><p className="eyebrow">银龄守护 · 真实求助信息</p><h2 id="action-card-title">遇到可疑情况，先做这六步</h2><p>适用于中国大陆。本卡不代替报警、医疗或金融专业意见。</p></header>
      <ol className="action-card-steps">{steps.map((step, index) => <li key={step.title}><span className="action-card-number" aria-hidden="true">{index + 1}</span><div><h3>{step.title}</h3><p>{step.text}</p></div></li>)}</ol>
      <footer><strong>不要仅凭来电显示相信对方。</strong><p>有疑问时挂断，自行拨打 96110 或 110 核实。本站不接听电话、不代为报警，也不收集个人资料。</p><p className="helper-text">来源：{sourceNames}。</p></footer>
    </article>
    </div>
  </Page>;
}
