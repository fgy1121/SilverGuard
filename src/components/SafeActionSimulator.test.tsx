import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SafeActionSimulator } from './SafeActionSimulator';
import type { SafeActionNode } from '../core/types';

function node(overrides: Partial<SafeActionNode> = {}): SafeActionNode {
  return {
    id: 'safe-1', kind: 'safeAction', text: '', actionLabel: '保护信息', skills: ['protectSecrets'],
    steps: ['拒绝提供验证码', '结束可疑通话'], nextId: 'summary', ...overrides,
  };
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe('SafeActionSimulator', () => {
  it('requires every simulated step before allowing completion', () => {
    const onComplete = vi.fn();
    render(<SafeActionSimulator node={node()} attemptId="attempt-1" onComplete={onComplete} />);
    const confirm = screen.getByRole('button', { name: '确认完成模拟安全动作' });
    expect(confirm).toBeDisabled();
    document.querySelectorAll<HTMLButtonElement>('.simulator-step').forEach((button) => act(() => button.click()));
    expect(confirm).toBeEnabled();
    confirm.click();
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('keeps the simulation local and allows a checked step to be undone', () => {
    const onComplete = vi.fn();
    render(<SafeActionSimulator node={node()} attemptId="attempt-2" onComplete={onComplete} />);
    const first = screen.getByRole('button', { name: /拒绝提供验证码/ });
    act(() => first.click());
    expect(first).toHaveAttribute('aria-pressed', 'true');
    act(() => first.click());
    expect(first).toHaveAttribute('aria-pressed', 'false');
    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByText(/不连接任何真实服务/)).toBeInTheDocument();
  });

  it('recovers partial checklist progress after a refresh for the same attempt', () => {
    const firstRender = render(<SafeActionSimulator node={node()} attemptId="attempt-refresh" onComplete={vi.fn()} />);
    act(() => screen.getByRole('button', { name: /拒绝提供验证码/ }).click());
    firstRender.unmount();
    render(<SafeActionSimulator node={node()} attemptId="attempt-refresh" onComplete={vi.fn()} />);
    expect(screen.getByRole('button', { name: /拒绝提供验证码/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /结束可疑通话/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('turns a simulated contact into an ended state', () => {
    const onComplete = vi.fn();
    render(<SafeActionSimulator node={node({ simulation: 'contact', steps: ['结束模拟联系'] })} attemptId="attempt-contact" onComplete={onComplete} />);
    expect(screen.getByText('模拟联系正在接通')).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: /结束模拟联系/ }).click());
    expect(screen.getByText('模拟联系已结束')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '确认完成模拟安全动作' })).toBeEnabled();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('enforces ordered steps only when the node requests it', () => {
    render(<SafeActionSimulator node={node({ ordered: true })} attemptId="attempt-ordered" onComplete={vi.fn()} />);
    const second = screen.getByRole('button', { name: /结束可疑通话/ });
    expect(second).toBeDisabled();
    act(() => screen.getByRole('button', { name: /拒绝提供验证码/ }).click());
    expect(second).toBeEnabled();
  });
});
