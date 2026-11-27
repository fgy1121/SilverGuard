import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../app/useApp';
import { Modal } from './Modal';

export function ScenarioLink({ to, scenarioId, className, children }: { to: string; scenarioId: string; className?: string; children: ReactNode }) {
  const { activeAttempt } = useApp();
  const [confirming, setConfirming] = useState(false);
  const navigate = useNavigate();
  const needsConfirmation = Boolean(activeAttempt && (activeAttempt.scenarioId !== scenarioId || to.includes('new=1')));
  return <>
    <Link className={className} to={to} onClick={(event) => {
      if (!needsConfirmation) return;
      event.preventDefault();
      setConfirming(true);
    }}>{children}</Link>
    {confirming && <Modal title="换一个情景练习？" onClose={() => setConfirming(false)}>
      <p>当前练习还没有完成。换练后，旧练习会标为“已换练”，不会记为完成。</p>
      <button className="button button-primary" type="button" onClick={() => { setConfirming(false); navigate(to); }}>放弃当前练习并换练</button>
      <button className="button button-secondary" type="button" onClick={() => { setConfirming(false); if (activeAttempt) navigate(`/practice/${activeAttempt.scenarioId}`); }}>继续当前练习</button>
      <button className="button button-quiet" type="button" onClick={() => setConfirming(false)}>取消</button>
    </Modal>}
  </>;
}
