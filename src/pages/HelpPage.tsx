import { ArrowLeft, BadgeCheck, Banknote, HeartPulse, Phone, Printer, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Page } from '../components/Page';
import { SourceList } from '../components/SourceList';
import { SpeechButton } from '../components/SpeechButton';
import { useApp } from '../app/useApp';

const helpText = `真实求助指南，适用于中国大陆。怀疑遇到诈骗时，停止转账，不提供验证码、密码等敏感信息，停止可疑屏幕共享，通过自己查找的可信渠道核实。可拨打96110防骗咨询。96110用于预警劝阻、防骗咨询和涉诈举报，不替代110报警。不要仅凭来电显示相信对方，有疑问时挂断，自行拨打96110或110核实。已经转账或提供敏感信息时，立即通过银行或支付平台的官方渠道联系，尝试止付或保护账户，保存已有证据，不要为保存证据继续与可疑方互动，尽快拨打110报警。追回难度极大，不能承诺追回。涉及身体或药品时，咨询正规医疗机构，不要擅自停止治疗。`;

export function HelpPage() {
  const { preferences } = useApp();
  return <Page title="真实求助指南">
    <div className="real-notice"><ShieldAlert aria-hidden="true" /><div><strong>以下是真实求助信息，不是演练</strong><p>适用于中国大陆。本站不接听电话、不代为报警，也不判断你是否真的遇到诈骗。</p></div></div>
    <SpeechButton text={helpText} rate={preferences.speechRate} label="真实求助指南" />
    <Link to="/" className="text-link"><ArrowLeft aria-hidden="true" /> 返回首页</Link>
    <section className="help-section card" aria-labelledby="suspected-title"><div className="help-icon"><Phone aria-hidden="true" /></div><div><h2 id="suspected-title">怀疑遇到诈骗</h2><ul><li>停止转账，不提供验证码、密码等敏感信息。</li><li>停止可疑屏幕共享，不再按对方指示操作。</li><li>通过自己查找的可信渠道核实，可拨打 <strong>96110</strong> 防骗咨询。</li><li>接到 96110 官方预警劝阻电话，应及时听取劝阻；不要仅凭来电显示相信对方，有疑问可挂断后独立核实来源。</li></ul><p><strong>96110</strong> 用于预警劝阻、防骗咨询和涉诈举报，不替代 110 报警。</p></div></section>
    <section className="help-section help-urgent card" aria-labelledby="lost-title"><div className="help-icon"><Banknote aria-hidden="true" /></div><div><h2 id="lost-title">已经转账或提供敏感信息</h2><ol><li>立即通过银行或支付平台的<strong>官方渠道</strong>联系，尝试止付或保护账户。</li><li>保存聊天、通话、转账等已有证据；不要为保存证据继续与可疑方互动。</li><li>尽快拨打 <strong>110</strong> 报警，或到就近派出所报案。</li></ol><p>追回难度极大，不能承诺追回。越早联系官方渠道和报警越重要。</p></div></section>
    <section className="help-section card" aria-labelledby="health-title"><div className="help-icon"><HeartPulse aria-hidden="true" /></div><div><h2 id="health-title">涉及身体或药品</h2><p>咨询正规医疗机构。不要轻信保健品替代治疗的说法，也不要擅自停止治疗。</p></div></section>
    <div className="help-boundary card"><BadgeCheck aria-hidden="true" /><p>本页只展示号码及用途，不提供拨号链接，不收集姓名、号码、银行卡、健康信息或证据。拨打由你自行决定。</p></div>
    <Link className="button button-secondary no-print" to="/action-card"><Printer aria-hidden="true" /> 打开可打印的安全行动卡</Link>
    <SourceList ids={['R3', 'R4', 'R5', 'R6', 'R7', 'R10', 'R11']} />
  </Page>;
}
