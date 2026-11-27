import { useEffect, useState } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import type { SafeActionNode } from '../core/types';

function readChecked(key: string, count: number): number[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is number => Number.isInteger(item) && item >= 0 && item < count) : [];
  } catch {
    return [];
  }
}

export function SafeActionSimulator({ node, attemptId, onComplete, disabled = false }: {
  node: SafeActionNode;
  attemptId: string;
  onComplete: () => void;
  disabled?: boolean;
}) {
  const steps = node.steps?.length ? node.steps : [node.actionLabel];
  const storageKey = `silverguard-simulator:${attemptId}:${node.id}`;
  const [checked, setChecked] = useState<number[]>(() => readChecked(storageKey, steps.length));
  const allChecked = checked.length === steps.length;
  const stateful = node.simulation === 'contact' || node.simulation === 'screenShare';

  useEffect(() => {
    try { sessionStorage.setItem(storageKey, JSON.stringify(checked)); } catch { /* Local state still works when storage is unavailable. */ }
  }, [checked, storageKey]);

  const toggle = (index: number) => {
    if (disabled) return;
    if (stateful) {
      if (!checked.includes(index)) setChecked([index]);
      return;
    }
    setChecked((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index]);
  };

  const firstIncomplete = steps.findIndex((_, index) => !checked.includes(index));
  return <div className="safe-action-simulator">
    <div className="simulator-heading"><ShieldCheck aria-hidden="true" /><div><h3>模拟安全动作</h3><p>{node.actionLabel}</p></div></div>
    <p className="helper-text">{node.ordered ? '请按顺序完成下面的模拟动作。' : '下面的模拟动作可以按任意顺序完成。'}这里只记录你的模拟选择，不连接任何真实服务。</p>
    {stateful && <div className={`simulator-state simulator-state-${node.simulation}`} role="status">
      {allChecked
        ? node.simulation === 'screenShare' ? '模拟屏幕共享已结束' : '模拟联系已结束'
        : node.simulation === 'screenShare' ? '模拟屏幕共享正在进行' : '模拟联系正在接通'}
    </div>}
    <ol className="simulator-steps">{steps.map((step, index) => <li key={step}><button className="simulator-step" type="button" aria-pressed={checked.includes(index)} disabled={disabled || Boolean(node.ordered && firstIncomplete >= 0 && index > firstIncomplete) || (stateful && checked.includes(index))} onClick={() => toggle(index)}><span aria-hidden="true">{checked.includes(index) ? <Check /> : index + 1}</span><span>{step}</span></button></li>)}</ol>
    <button className="button button-primary button-hero" type="button" disabled={disabled || !allChecked} onClick={onComplete}>确认完成模拟安全动作</button>
    {!allChecked && <p className="helper-text" role="status">还需确认 {steps.length - checked.length} 个模拟动作。</p>}
  </div>;
}
