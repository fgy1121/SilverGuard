import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectSpeechCapability, useSpeech } from './useSpeech';

class MockUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onstart: ((event: SpeechSynthesisEvent) => void) | null = null;
  onend: ((event: SpeechSynthesisEvent) => void) | null = null;
  onerror: ((event: SpeechSynthesisErrorEvent) => void) | null = null;
  constructor(text: string) { this.text = text; }
}

function mockSpeech(voices: Partial<SpeechSynthesisVoice>[] = [{ lang: 'zh-CN', localService: true }]) {
  let current: MockUtterance | null = null;
  const synth = {
    paused: false,
    getVoices: () => voices as SpeechSynthesisVoice[],
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    cancel: vi.fn(() => { synth.paused = false; }),
    pause: vi.fn(() => { synth.paused = true; }),
    resume: vi.fn(() => { synth.paused = false; }),
    speak: vi.fn((utterance: MockUtterance) => {
      current = utterance;
      utterance.onstart?.(new Event('start') as SpeechSynthesisEvent);
    }),
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
  return { synth, current: () => current };
}

afterEach(() => vi.unstubAllGlobals());

describe('U12 speech capability and lifecycle', () => {
  it('reports unsupported speech without breaking the text path', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const { result } = renderHook(() => useSpeech('文字练习', 0.9));
    expect(detectSpeechCapability().supported).toBe(false);
    expect(result.current.supported).toBe(false);
  });

  it('detects no Chinese voice separately from API support', () => {
    mockSpeech([{ lang: 'en-US', localService: true }]);
    const capability = detectSpeechCapability();
    expect(capability.supported).toBe(true);
    expect(capability.hasChinese).toBe(false);
  });

  it('warns when only network Chinese voices are available', () => {
    mockSpeech([{ lang: 'zh-CN', localService: false }]);
    expect(detectSpeechCapability().mayUseNetwork).toBe(true);
  });

  it('cancels active speech when text changes', () => {
    const { synth } = mockSpeech();
    const { result, rerender } = renderHook(({ text }) => useSpeech(text, 0.9), { initialProps: { text: '第一页' } });
    act(() => result.current.speak());
    synth.cancel.mockClear();
    rerender({ text: '第二页' });
    expect(synth.cancel).toHaveBeenCalledTimes(1);
  });

  it('cancels active speech on unmount', () => {
    const { synth } = mockSpeech();
    const { result, unmount } = renderHook(() => useSpeech('第一页', 0.9));
    act(() => result.current.speak());
    synth.cancel.mockClear();
    unmount();
    expect(synth.cancel).toHaveBeenCalledTimes(1);
  });

  it('supports speak, pause, resume and stop state transitions', () => {
    const { synth } = mockSpeech();
    const { result } = renderHook(() => useSpeech('朗读内容', 0.9));
    act(() => result.current.speak());
    expect(result.current.status).toBe('speaking');
    expect(synth.speak).toHaveBeenCalledOnce();
    act(() => result.current.pause());
    expect(result.current.status).toBe('paused');
    expect(synth.pause).toHaveBeenCalledOnce();
    act(() => result.current.resume());
    expect(result.current.status).toBe('speaking');
    expect(synth.resume).toHaveBeenCalledOnce();
    act(() => result.current.stop());
    expect(result.current.status).toBe('idle');
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('ignores stale callbacks after the page text changes', () => {
    const { current } = mockSpeech();
    const { result, rerender } = renderHook(({ text }) => useSpeech(text, 0.9), { initialProps: { text: '第一页' } });
    act(() => result.current.speak());
    const stale = current();
    rerender({ text: '第二页' });
    act(() => stale?.onend?.(new Event('end') as SpeechSynthesisEvent));
    expect(result.current.status).toBe('idle');
    expect(result.current.message).toBe('');
  });

  it('keeps text available when speech synthesis fails', () => {
    const { current } = mockSpeech();
    const { result } = renderHook(() => useSpeech('朗读内容', 0.9));
    act(() => result.current.speak());
    act(() => current()?.onerror?.({ error: 'synthesis-failed' } as SpeechSynthesisErrorEvent));
    expect(result.current.status).toBe('error');
    expect(result.current.message).toContain('练习不受影响');
  });

  it('contains voice query failures without breaking the text path', () => {
    const synth = {
      paused: false,
      getVoices: () => { throw new Error('voice query failed'); },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      cancel: vi.fn(),
      speak: vi.fn(),
    };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    expect(detectSpeechCapability()).toMatchObject({ supported: true, hasChinese: false, queryFailed: true });
    const { result } = renderHook(() => useSpeech('朗读内容', 0.9));
    act(() => result.current.speak());
    expect(result.current.status).toBe('error');
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it('contains speech event registration failures', () => {
    const synth = {
      paused: false,
      getVoices: () => [{ lang: 'zh-CN', localService: true }],
      addEventListener: () => { throw new Error('registration failed'); },
      removeEventListener: vi.fn(),
      cancel: vi.fn(),
      speak: vi.fn(),
    };
    vi.stubGlobal('speechSynthesis', synth);
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance);
    expect(() => renderHook(() => useSpeech('朗读内容', 0.9))).not.toThrow();
  });

  it('never substitutes a default voice when no Chinese voice is available', () => {
    const { synth } = mockSpeech([{ lang: 'en-US', localService: true }]);
    const { result } = renderHook(() => useSpeech('朗读内容', 0.9));
    act(() => result.current.speak());
    expect(result.current.status).toBe('error');
    expect(result.current.message).toContain('不会改用默认语音');
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it('prefers a local Chinese voice over a network Chinese voice', () => {
    const { synth, current } = mockSpeech([{ lang: 'zh-CN', localService: false }, { lang: 'zh-CN', localService: true }]);
    const { result } = renderHook(() => useSpeech('朗读内容', 0.9));
    act(() => result.current.speak());
    expect(current()?.voice?.localService).toBe(true);
    expect(synth.speak).toHaveBeenCalledOnce();
  });

  it('allows only one shared speech owner and returns the previous hook to idle', () => {
    const { synth } = mockSpeech();
    const first = renderHook(() => useSpeech('第一段', 0.9));
    const second = renderHook(() => useSpeech('第二段', 0.9));
    act(() => first.result.current.speak());
    act(() => second.result.current.speak());
    expect(first.result.current.status).toBe('idle');
    expect(second.result.current.status).toBe('speaking');
    expect(synth.speak).toHaveBeenCalledTimes(2);
    expect(synth.cancel).toHaveBeenCalled();
  });

  it('does not let a non-owner stop or unmount cancel the active component speech', () => {
    const { synth } = mockSpeech();
    const first = renderHook(() => useSpeech('第一段', 0.9));
    const second = renderHook(() => useSpeech('第二段', 0.9));
    act(() => first.result.current.speak());
    synth.cancel.mockClear();
    act(() => second.result.current.stop());
    second.unmount();
    expect(synth.cancel).not.toHaveBeenCalled();
    expect(first.result.current.status).toBe('speaking');
  });

  it('does not let a non-owner text update cancel the active component speech', () => {
    const { synth } = mockSpeech();
    const first = renderHook(() => useSpeech('第一段', 0.9));
    const second = renderHook(({ text }) => useSpeech(text, 0.9), { initialProps: { text: '第二段' } });
    act(() => first.result.current.speak());
    synth.cancel.mockClear();
    second.rerender({ text: '第二段已更新' });
    expect(synth.cancel).not.toHaveBeenCalled();
    expect(first.result.current.status).toBe('speaking');
  });

  it('ignores stale callbacks from a preempted owner', () => {
    const { synth, current } = mockSpeech();
    const first = renderHook(() => useSpeech('第一段', 0.9));
    const second = renderHook(() => useSpeech('第二段', 0.9));
    act(() => first.result.current.speak());
    const stale = current();
    synth.cancel.mockClear();
    act(() => second.result.current.speak());
    act(() => stale?.onend?.(new Event('end') as SpeechSynthesisEvent));
    expect(first.result.current.status).toBe('idle');
    expect(second.result.current.status).toBe('speaking');
    expect(synth.cancel).toHaveBeenCalledTimes(1);
  });
});
