import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppContext, type SaveResult, type Snapshot, type StorageMode } from './app-context';
import { Repository } from '../db/repository';
import { SilverGuardDB, fallbackPreferences } from '../db/schema';
import { DEFAULT_PREFERENCES, type Attempt, type Preferences } from '../core/types';
import { abandonAttempt, advanceToSafeAction as advanceAttemptToSafeAction, beginAttempt, completeSafeAction, retryChoice, selectChoice } from '../core/training/engine';
import { getScenario } from '../content/scenarios';

const EMPTY: Snapshot = { attempts: [], preferences: DEFAULT_PREFERENCES, activeAttempt: null, quarantinedIds: [] };
const CONFLICT_MESSAGE = '另一个标签页刚更新了练习。已重新读取最新状态，请确认后再操作。';

export function AppProvider({ children }: { children: ReactNode }) {
  const repository = useRef<Repository | null>(null);
  const snapshotRef = useRef<Snapshot>(EMPTY);
  const modeRef = useRef<StorageMode>('persistent');
  const busy = useRef(false);
  const idleWaiters = useRef<(() => void)[]>([]);
  const mutationGeneration = useRef(0);
  const reloadGeneration = useRef(0);
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [ready, setReady] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>('persistent');
  const [storageMessage, setStorageMessage] = useState('');

  const apply = useCallback((next: Snapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const enterTemporary = useCallback((message: string) => {
    modeRef.current = 'temporary';
    setStorageMode('temporary');
    setStorageMessage(message);
  }, []);

  const reload = useCallback(async () => {
    if (!repository.current || modeRef.current === 'temporary') return;
    const request = ++reloadGeneration.current;
    const generation = mutationGeneration.current;
    try {
      const loaded = await repository.current.load();
      if (request !== reloadGeneration.current || generation !== mutationGeneration.current || (modeRef.current as StorageMode) === 'temporary') return;
      apply(loaded);
      setStorageMessage(loaded.quarantinedIds.length
        ? `已隔离 ${loaded.quarantinedIds.length} 条无法识别的本机记录，未删除原记录。`
        : '');
    } catch {
      if (request === reloadGeneration.current && generation === mutationGeneration.current && (modeRef.current as StorageMode) !== 'temporary') {
        enterTemporary('读取本机记录没有成功。当前页面仍可练习，但刷新后不会保留临时操作。');
      }
    }
  }, [apply, enterTemporary]);

  useEffect(() => {
    const repo = new Repository(new SilverGuardDB());
    repository.current = repo;
    let cancelled = false;
    const request = ++reloadGeneration.current;
    const generation = mutationGeneration.current;
    void repo.load().then((value) => {
      if (cancelled || request !== reloadGeneration.current || generation !== mutationGeneration.current || modeRef.current === 'temporary') return;
      apply(value);
      setStorageMessage(value.quarantinedIds.length
        ? `已隔离 ${value.quarantinedIds.length} 条无法识别的本机记录，未删除原记录。`
        : '');
    }).catch(() => {
      if (!cancelled && modeRef.current !== 'temporary') enterTemporary('浏览器暂时无法使用本地存储。仍可临时练习，但不会保存，也不会显示保存成功。');
    }).finally(() => {
      if (!cancelled) setReady(true);
    });
    const unsubscribe = repo.subscribe(() => { void reload(); });
    return () => {
      cancelled = true;
      unsubscribe();
      repo.close();
      repository.current = null;
    };
  }, [apply, enterTemporary, reload]);

  const replaceInMemory = useCallback((next: Attempt) => {
    const current = snapshotRef.current;
    const previous = current.activeAttempt;
    const attempts = previous
      ? [...current.attempts.filter((item) => item.id !== previous.id), abandonAttempt(previous, Date.now(), 'replaced')]
      : current.attempts;
    apply({ ...current, attempts: [...attempts, next], activeAttempt: next });
  }, [apply]);

  const commitAttempt = useCallback((next: Attempt) => {
    const current = snapshotRef.current;
    apply({
      ...current,
      attempts: current.attempts.map((item) => item.id === next.id ? next : item),
      activeAttempt: next.status === 'in_progress' ? next : null,
    });
  }, [apply]);

  const assertIdle = () => {
    if (busy.current) throw new Error('正在保存，请稍候');
    busy.current = true;
  };

  const waitForIdle = useCallback(() => busy.current
    ? new Promise<void>((resolve) => { idleWaiters.current.push(resolve); })
    : Promise.resolve(), []);

  const releaseMutation = useCallback(() => {
    busy.current = false;
    const waiters = idleWaiters.current.splice(0);
    for (const resolve of waiters) resolve();
  }, []);

  const startScenario = useCallback(async (scenarioId: string, options: { restart?: boolean } = {}) => {
    const scenario = getScenario(scenarioId);
    if (!scenario) throw new Error('找不到这个情景');
    await waitForIdle();
    const current = snapshotRef.current;
    const previous = current.activeAttempt;
    if (!options.restart && previous?.scenarioId === scenarioId && previous.scenarioVersion === scenario.version) return previous;
    mutationGeneration.current += 1;
    assertIdle();
    try {
      if (modeRef.current === 'temporary') {
        const next = beginAttempt(scenario, Date.now(), undefined, current.preferences.familyMode ? 'family' : 'learning');
        replaceInMemory(next);
        return next;
      }
      const next = beginAttempt(scenario, Date.now(), undefined, current.preferences.familyMode ? 'family' : 'learning');
      let result;
      try {
        result = await repository.current!.replaceActive(previous, next);
      } catch {
        enterTemporary('开始练习没有保存成功。已切换为临时模式，刷新后不会保留本次练习。');
        replaceInMemory(next);
        return next;
      }
      if (result.status === 'invalid') throw new Error(result.message);
      if (result.status === 'conflict') {
        await reload();
        throw new Error(CONFLICT_MESSAGE);
      }
      const existing = snapshotRef.current;
      apply({
        ...existing,
        attempts: previous
          ? [...existing.attempts.filter((item) => item.id !== previous.id), abandonAttempt(previous, Date.now(), 'replaced'), result.attempt]
          : [...existing.attempts, result.attempt],
        activeAttempt: result.attempt,
      });
      return result.attempt;
    } finally {
      releaseMutation();
    }
  }, [apply, enterTemporary, reload, releaseMutation, replaceInMemory, waitForIdle]);

  const mutate = useCallback(async (transform: (attempt: Attempt) => Attempt | null) => {
    const active = snapshotRef.current.activeAttempt;
    if (!active) throw new Error('没有进行中的练习');
    mutationGeneration.current += 1;
    assertIdle();
    try {
      if (modeRef.current === 'temporary') {
        const scenario = getScenario(active.scenarioId);
        const next = scenario ? transform(active) : null;
        if (!next) throw new Error('当前练习状态已变化，请刷新后重试。');
        commitAttempt(next);
        return;
      }
      let result;
      try {
        result = await repository.current!.mutateActive(active, transform);
      } catch {
        enterTemporary('本次操作没有保存成功。已切换为临时模式，刷新后不会保留临时操作。');
        const scenario = getScenario(active.scenarioId);
        const next = scenario ? transform(active) : null;
        if (!next) throw new Error('当前练习状态已变化，请刷新后重试。');
        commitAttempt(next);
        return;
      }
      if (result.status === 'invalid') throw new Error(result.message);
      if (result.status === 'conflict') {
        await reload();
        throw new Error(CONFLICT_MESSAGE);
      }
      commitAttempt(result.attempt);
    } finally {
      releaseMutation();
    }
  }, [commitAttempt, enterTemporary, reload, releaseMutation]);

  const choose = useCallback((choiceId: string) => mutate((attempt) => {
    const scenario = getScenario(attempt.scenarioId);
    return scenario ? selectChoice(attempt, scenario, choiceId) : null;
  }), [mutate]);

  const advanceToSafeAction = useCallback(() => mutate((attempt) => {
    const scenario = getScenario(attempt.scenarioId);
    return scenario ? advanceAttemptToSafeAction(attempt, scenario) : null;
  }), [mutate]);

  const performSafeAction = useCallback(() => mutate((attempt) => {
    const scenario = getScenario(attempt.scenarioId);
    return scenario ? completeSafeAction(attempt, scenario) : null;
  }), [mutate]);

  const retry = useCallback(() => mutate((attempt) => {
    const scenario = getScenario(attempt.scenarioId);
    return scenario ? retryChoice(attempt, scenario) : null;
  }), [mutate]);

  const skip = useCallback(() => mutate((attempt) => abandonAttempt(attempt, Date.now(), 'skipped')), [mutate]);

  const updatePreferences = useCallback(async (preferences: Preferences): Promise<SaveResult> => {
    mutationGeneration.current += 1;
    assertIdle();
    apply({ ...snapshotRef.current, preferences });
    try {
      if (modeRef.current === 'temporary') return 'temporary';
      try {
        await repository.current!.savePreferences(preferences);
      } catch {
        enterTemporary('设置没有保存成功。当前选择已临时应用，刷新后不会保留。');
        return 'temporary';
      }
      return 'persisted';
    } finally {
      releaseMutation();
    }
  }, [apply, enterTemporary, releaseMutation]);

  const clearData = useCallback(async (): Promise<SaveResult> => {
    mutationGeneration.current += 1;
    assertIdle();
    try {
      if (modeRef.current === 'temporary') {
        apply({ ...EMPTY, preferences: fallbackPreferences() });
        return 'temporary';
      }
      await repository.current!.clear();
      apply({ ...EMPTY, preferences: fallbackPreferences() });
      setStorageMessage('');
      return 'persisted';
    } catch (error) {
      setStorageMessage('删除没有成功，本机记录和设置保持不变。');
      throw error;
    } finally {
      releaseMutation();
    }
  }, [apply, releaseMutation]);

  return <AppContext.Provider value={{
    ...snapshot, ready, storageMode, storageAvailable: storageMode === 'persistent', storageMessage,
    startScenario, choose, advanceToSafeAction, performSafeAction, retry, skip, updatePreferences, clearData,
  }}>
    {children}
  </AppContext.Provider>;
}
