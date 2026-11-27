import 'fake-indexeddb/auto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AppProvider } from './AppContext';
import { useApp } from './useApp';
import { Repository } from '../db/repository';

function wrapper({ children }: { children: ReactNode }) {
  return <AppProvider>{children}</AppProvider>;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('silverguard');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AppContext storage boundaries', () => {
  it('uses memory only after storage initialization fails', async () => {
    vi.spyOn(globalThis, 'indexedDB', 'get').mockImplementation(() => { throw new Error('disabled'); });
    const replace = vi.spyOn(Repository.prototype, 'replaceActive');
    const mutate = vi.spyOn(Repository.prototype, 'mutateActive');
    const save = vi.spyOn(Repository.prototype, 'savePreferences');
    const clear = vi.spyOn(Repository.prototype, 'clear');
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.storageMode).toBe('temporary');
    await act(async () => { await result.current.startScenario('S01'); });
    await act(async () => { await result.current.choose('s01-a'); });
    await act(async () => { await result.current.updatePreferences({ ...result.current.preferences, familyMode: true }); });
    await act(async () => { await result.current.clearData(); });
    expect(replace).not.toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(result.current.attempts).toEqual([]);
  });

  it('keeps current records when persistent deletion fails', async () => {
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { await result.current.startScenario('S01'); });
    vi.spyOn(Repository.prototype, 'clear').mockRejectedValueOnce(new Error('delete failed'));
    await act(async () => { await expect(result.current.clearData()).rejects.toThrow('delete failed'); });
    expect(result.current.attempts).toHaveLength(1);
    expect(result.current.activeAttempt?.scenarioId).toBe('S01');
    expect(result.current.storageMessage).toContain('删除没有成功');
  });

  it('returns persisted only after real deletion and resets settings', async () => {
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { await result.current.startScenario('S01'); });
    await act(async () => { await result.current.updatePreferences({ ...result.current.preferences, highContrast: true }); });
    let outcome: string | undefined;
    await act(async () => { outcome = await result.current.clearData(); });
    expect(outcome).toBe('persisted');
    expect(result.current.attempts).toEqual([]);
    expect(result.current.activeAttempt).toBeNull();
    expect(result.current.preferences.highContrast).toBe(false);
  });

  it('waits for an in-flight settings save before starting a scenario', async () => {
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    let releaseSave!: () => void;
    vi.spyOn(Repository.prototype, 'savePreferences').mockImplementation(() => new Promise<void>((resolve) => { releaseSave = resolve; }));
    let settingsSave!: ReturnType<typeof result.current.updatePreferences>;
    act(() => { settingsSave = result.current.updatePreferences({ ...result.current.preferences, highContrast: true }); });
    let scenarioStart!: ReturnType<typeof result.current.startScenario>;
    act(() => { scenarioStart = result.current.startScenario('S01'); });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.activeAttempt).toBeNull();
    await act(async () => {
      releaseSave();
      await settingsSave;
      await scenarioStart;
    });
    expect(result.current.activeAttempt?.scenarioId).toBe('S01');
  });

  it('starts family attempts without counting them as independent evidence', async () => {
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.ready).toBe(true));
    await act(async () => { await result.current.updatePreferences({ ...result.current.preferences, familyMode: true }); });
    let mode: string | undefined;
    await act(async () => { mode = (await result.current.startScenario('S01')).mode; });
    expect(mode).toBe('family');
    expect(result.current.activeAttempt?.mode).toBe('family');
  });
});
