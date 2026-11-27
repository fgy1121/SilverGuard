import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../app/useApp';
import { Modal } from './Modal';

export function ScenarioLink({ to, scenarioId, className, children }: { to: string; scenarioId: string; className?: string; children: ReactNode }) {
  const { activeAttempt, startScenario } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const restart = to.includes('new=1');
  const needsConfirmation = Boolean(activeAttempt && (activeAttempt.scenarioId !== scenarioId || restart));
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await startScenario(scenarioId, { restart });
      setConfirming(false);
      navigate(`/practice/${scenarioId}`, { replace: true });
    } catch {
      setError('换练没有成功，当前练习保持不变。请稍后重试。');
    } finally {
      setBusy(false);
    }
  };
  return <>
    <Link className={className} to={to} onClick={(event) => {
      if (!needsConfirmation) return;
      event.preventDefault();
      setError('');
      setConfirming(true);
    }}>{children}</Link>
    {confirming && <Modal title={restart ? '重新开始这个情景？' : '换一个情景练习？'} onClose={() => { if (!busy) setConfirming(false); }}>
      <p>{restart ? '当前进度会标为“已换练”，不会记为完成；旧记录仍会保留。' : '当前练习还没有完成。换练后，旧练习会标为“已换练”，不会记为完成。'}</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="button button-primary" type="button" disabled={busy} onClick={() => void confirm()}>{restart ? '确认重新开始' : '放弃当前练习并换练'}</button>
      <button className="button button-secondary" type="button" disabled={busy} onClick={() => { setConfirming(false); if (activeAttempt) navigate(`/practice/${activeAttempt.scenarioId}`); }}>继续当前练习</button>
      <button className="button button-quiet" type="button" disabled={busy} onClick={() => setConfirming(false)}>取消</button>
    </Modal>}
  </>;
}
