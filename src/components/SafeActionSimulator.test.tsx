import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SafeActionSimulator } from './SafeActionSimulator';

afterEach(cleanup);

describe('SafeActionSimulator', () => {
  it('requires every simulated step before allowing completion', () => {
    const onComplete = vi.fn();
    render(<SafeActionSimulator scenarioId="S01" actionLabel="保护信息" onComplete={onComplete} />);
    const confirm = screen.getByRole('button', { name: '确认完成模拟安全动作' });
    expect(confirm).toBeDisabled();
    document.querySelectorAll<HTMLButtonElement>('.simulator-step').forEach((button) => act(() => button.click()));
    expect(confirm).toBeEnabled();
    confirm.click();
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('keeps the simulation local and allows a checked step to be undone', () => {
    const onComplete = vi.fn();
    render(<SafeActionSimulator scenarioId="S09" actionLabel="拒绝远程控制" onComplete={onComplete} />);
    const first = screen.getByRole('button', { name: /拒绝远程控制/ });
    act(() => first.click());
    expect(first).toHaveAttribute('aria-pressed', 'true');
    act(() => first.click());
    expect(first).toHaveAttribute('aria-pressed', 'false');
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByText(/不连接任何真实服务/)).toBeInTheDocument();
  });
});
