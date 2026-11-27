import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectSpeechCapability, useSpeech } from './useSpeech';

afterEach(() => vi.unstubAllGlobals());

describe('U12 speech capability and lifecycle', () => {
  it('reports unsupported speech without breaking the text path', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const { result } = renderHook(() => useSpeech('文字练习', 0.9));
    expect(detectSpeechCapability().supported).toBe(false);
    expect(result.current.supported).toBe(false);
  });

  it('detects no Chinese voice separately from API support', () => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'en-US', localService: true }], addEventListener: vi.fn(), removeEventListener: vi.fn(), cancel: vi.fn(), speak: vi.fn() });
    const capability = detectSpeechCapability();
    expect(capability.supported).toBe(true);
    expect(capability.hasChinese).toBe(false);
  });

  it('warns when only network Chinese voices are available', () => {
    vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'zh-CN', localService: false }], addEventListener: vi.fn(), removeEventListener: vi.fn(), cancel: vi.fn(), speak: vi.fn() });
    expect(detectSpeechCapability().mayUseNetwork).toBe(true);
  });

  it('cancels speech on unmount and when text changes', () => {
    const cancel = vi.fn();
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], addEventListener: vi.fn(), removeEventListener: vi.fn(), cancel, speak: vi.fn() });
    const { rerender, unmount } = renderHook(({ text }) => useSpeech(text, 0.9), { initialProps: { text: '第一页' } });
    cancel.mockClear();
    rerender({ text: '第二页' });
    expect(cancel).toHaveBeenCalled();
    unmount();
    expect(cancel).toHaveBeenCalledTimes(2);
  });
});
