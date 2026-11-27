import { useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';

const stepsByScenario: Record<string, string[]> = {
  S01: ['拒绝提供验证码', '结束可疑通话', '自己查找官方渠道'],
  S02: ['停止屏幕共享', '不再按对方指示操作', '联系官方渠道求助'],
  S03: ['先暂停转账', '用原有号码核实', '请可信家人协助'],
  S04: ['不打开不明链接', '关闭可疑消息', '自己打开官方应用核实'],
  S05: ['先暂停付款', '核查资质和合同', '咨询可信人士'],
  S06: ['不擅自停止治疗', '暂缓购买', '咨询正规医疗机构'],
  S07: ['保护验证码', '不打开陌生链接', '从官方入口核实'],
  S08: ['自己打开官方应用', '核实服务提示', '按真实情况再决定'],
  S09: ['拒绝远程控制', '结束可疑联系', '通过官方渠道咨询'],
};

export function SafeActionSimulator({ scenarioId, actionLabel, onComplete, disabled = false }: {
  scenarioId: string;
  actionLabel: string;
  onComplete: () => void;
  disabled?: boolean;
}) {
  const [checked, setChecked] = useState<number[]>([]);
  const steps = stepsByScenario[scenarioId] ?? [actionLabel];
  const allChecked = checked.length === steps.length;
  const toggle = (index: number) => {
    if (disabled) return;
    setChecked((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index]);
  };
  return <div className="safe-action-simulator">
    <div className="simulator-heading"><ShieldCheck aria-hidden="true" /><div><h3>模拟安全动作</h3><p>{actionLabel}</p></div></div>
    <p className="helper-text">按顺序点选你在真实生活中会做的动作。这里只记录你的模拟选择，不连接任何真实服务。</p>
    <ol className="simulator-steps">{steps.map((step, index) => <li key={step}><button className="simulator-step" type="button" aria-pressed={checked.includes(index)} disabled={disabled} onClick={() => toggle(index)}><span aria-hidden="true">{checked.includes(index) ? <Check /> : index + 1}</span><span>{step}</span></button></li>)}</ol>
    <button className="button button-primary button-hero" type="button" disabled={disabled || !allChecked} onClick={onComplete}>确认完成模拟安全动作</button>
    {!allChecked && <p className="helper-text" role="status">还需确认 {steps.length - checked.length} 个模拟动作。</p>}
  </div>;
}
