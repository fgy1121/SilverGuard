import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppContext, type Snapshot } from './app-context';
import { Repository } from '../db/repository';
import { SilverGuardDB, fallbackPreferences } from '../db/schema';
import { DEFAULT_PREFERENCES, type Preferences } from '../core/types';
import { abandonAttempt, beginAttempt, completeSafeAction, retryChoice, selectChoice } from '../core/training/engine';
import { getScenario } from '../content/scenarios';


const EMPTY: Snapshot = { attempts: [], preferences: DEFAULT_PREFERENCES, activeAttempt: null };

export function AppProvider({ children }: { children: ReactNode }) {
  const repository = useRef<Repository | null>(null);
  const snapshotRef = useRef<Snapshot>(EMPTY);
  const busy = useRef(false);
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [ready, setReady] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [storageMessage, setStorageMessage] = useState('');

  const apply = useCallback((next: Snapshot) => {
    snapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const reload = useCallback(async () => {
    if (!repository.current || !storageAvailable) return;
    try {
      apply(await repository.current.load());
    } catch {
      setStorageAvailable(false);
      setStorageMessage('本地存储暂时不可用。可以在当前页面练习，但刷新后记录不会保留。');
    }
  }, [apply, storageAvailable]);

  useEffect(() => {
    const db = new SilverGuardDB();
    const repo = new Repository(db);
    repository.current = repo;
    let cancelled = false;
    repo.load().then((value) => {
      if (!cancelled) { apply(value); setReady(true); }
    }).catch(() => {
      if (!cancelled) {
        setStorageAvailable(false);
        setStorageMessage('浏览器无法使用本地存储。仍可临时练习，但不会保存，也不会显示保存成功。');
        setReady(true);
      }
    });
    const unsubscribe = repo.subscribe(() => { void reload(); });
    return () => {
      cancelled = true;
      unsubscribe();
      repo.close();
      repository.current = null;
    };
  }, [apply, reload]);

  const run = useCallback(async <T,>(operation: () => Promise<T>, memoryFallback: () => T): Promise<T> => {
    if (busy.current) throw new Error('正在保存，请稍候');
    busy.current = true;
    try {
      return await operation();
    } catch {
      const next = memoryFallback();
      apply({ ...snapshotRef.current, ...next });
      setStorageAvailable(false);
      setStorageMessage('保存没有成功。本次练习只在当前页面保留；刷新前可继续，但不会声称已保存。');
      return memoryResult(next);
    } finally {
      busy.current = false;
    }
  }, [apply]);

  const memoryResult = <T,>(value: T) => value;

  const startScenario = useCallback(async (scenarioId: string) => {
    const scenario = getScenario(scenarioId);
    if (!scenario) throw new Error('找不到这个情景');
    return run(async () => {
      const previous = snapshotRef.current.activeAttempt;
      if (previous && previous.scenarioId === scenarioId && previous.scenarioVersion === scenario.version) return previous;
      if (previous) {
        await repository.current!.finishActive(previous.id, (attempt) => abandonAttempt(attempt, Date.now(), 'replaced'));
      }
      const attempt = beginAttempt(scenario);
      await repository.current!.start(attempt);
      const loaded = await repository.current!.load();
      apply(loaded);
      return loaded.activeAttempt ?? attempt;
    }, () => {
      const current = snapshotRef.current;
      const previous = current.activeAttempt;
      const attempts = previous ? [...current.attempts.filter((item) => item.id !== previous.id), abandonAttempt(previous, Date.now(), 'replaced')] : current.attempts;
      const attempt = beginAttempt(scenario);
      const next = { attempts: [...attempts, attempt], preferences: current.preferences, activeAttempt: attempt };
      apply(next);
      return attempt;
    });
  }, [apply, run]);

  const choose = useCallback(async (choiceId: string) => {
    const active = snapshotRef.current.activeAttempt;
    if (!active) throw new Error('没有进行中的练习');
    await run(async () => {
      await repository.current!.mutateActive(active.id, (attempt) => {
        const scenario = getScenario(attempt.scenarioId);
        return scenario ? selectChoice(attempt, scenario, choiceId) : null;
      });
      await reload();
    }, () => {
      const scenario = getScenario(active.scenarioId)!;
      const nextAttempt = selectChoice(active, scenario, choiceId);
      if (!nextAttempt) return snapshotRef.current;
      return { ...snapshotRef.current, attempts: snapshotRef.current.attempts.map((item) => item.id === active.id ? nextAttempt : item), activeAttempt: nextAttempt };
    });
  }, [reload, run]);

  const performSafeAction = useCallback(async () => {
    const active = snapshotRef.current.activeAttempt;
    if (!active) throw new Error('没有进行中的练习');
    await run(async () => {
      await repository.current!.mutateActive(active.id, (attempt) => {
        const scenario = getScenario(attempt.scenarioId);
        return scenario ? completeSafeAction(attempt, scenario) : null;
      });
      await reload();
    }, () => {
      const scenario = getScenario(active.scenarioId)!;
      const nextAttempt = completeSafeAction(active, scenario);
      if (!nextAttempt) return snapshotRef.current;
      return { ...snapshotRef.current, attempts: snapshotRef.current.attempts.map((item) => item.id === active.id ? nextAttempt : item), activeAttempt: nextAttempt.status === 'in_progress' ? nextAttempt : null };
    });
  }, [reload, run]);

  const retry = useCallback(async () => {
    const active = snapshotRef.current.activeAttempt;
    if (!active) return;
    await run(async () => {
      await repository.current!.mutateActive(active.id, (attempt) => {
        const scenario = getScenario(attempt.scenarioId);
        return scenario ? retryChoice(attempt, scenario) : null;
      });
      await reload();
    }, () => {
      const nextAttempt = retryChoice(active, getScenario(active.scenarioId)!);
      if (!nextAttempt) return snapshotRef.current;
      return { ...snapshotRef.current, activeAttempt: nextAttempt, attempts: snapshotRef.current.attempts.map((item) => item.id === active.id ? nextAttempt : item) };
    });
  }, [reload, run]);

  const skip = useCallback(async () => {
    const active = snapshotRef.current.activeAttempt;
    if (!active) return;
    await run(async () => {
      await repository.current!.finishActive(active.id, (attempt) => abandonAttempt(attempt, Date.now(), 'skipped'));
      await reload();
    }, () => {
      const abandoned = abandonAttempt(active, Date.now(), 'skipped');
      return { ...snapshotRef.current, activeAttempt: null, attempts: snapshotRef.current.attempts.map((item) => item.id === active.id ? abandoned : item) };
    });
  }, [reload, run]);

  const updatePreferences = useCallback(async (preferences: Preferences) => {
    const valid = { ...preferences };
    await run(async () => {
      await repository.current!.savePreferences(valid);
      apply({ ...snapshotRef.current, preferences: valid });
    }, () => ({ preferences: valid }));
  }, [apply, run]);

  const clearData = useCallback(async () => {
    await run(async () => {
      await repository.current!.clear();
      apply({ ...EMPTY, preferences: { ...DEFAULT_PREFERENCES } });
    }, () => ({ ...EMPTY, preferences: fallbackPreferences() }));
  }, [apply, run]);

  return <AppContext.Provider value={{ ...snapshot, ready, storageAvailable, storageMessage, startScenario, choose, performSafeAction, retry, skip, updatePreferences, clearData }}>
    {children}
  </AppContext.Provider>;
}
