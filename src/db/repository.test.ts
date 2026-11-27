import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SilverGuardDB,
  parseAttempt,
  type StoredAttempt,
} from './schema';
import { DEFAULT_PREFERENCES, type Attempt, type DecisionEvent } from '../core/types';
import { Repository, type MutationResult } from './repository';
import {
  advanceToSafeAction,
  beginAttempt,
  completeSafeAction,
  selectChoice,
} from '../core/training/engine';
import { getNode, getScenario } from '../content/scenarios';

let sequence = 0;
let db: SilverGuardDB;
let repo: Repository;

beforeEach(async () => {
  db = new SilverGuardDB(`silverguard-test-${++sequence}`);
  repo = new Repository(db);
  await db.open();
});

afterEach(async () => {
  vi.restoreAllMocks();
  repo.close();
  await db.delete();
});

function saved(result: MutationResult): Attempt {
  expect(result.status).toBe('saved');
  if (result.status !== 'saved') throw new Error('expected saved result');
  return result.attempt;
}

function completedS01(id = 'completed'): Attempt {
  const scenario = getScenario('S01')!;
  let attempt = beginAttempt(scenario, 100, id);
  let now = 101;
  for (let guard = 0; guard < 10 && attempt.status === 'in_progress'; guard += 1) {
    const node = getNode(scenario, attempt.nodeId)!;
    if (node.kind === 'choice') {
      const next = selectChoice(attempt, scenario, node.choices[0].id, now++);
      if (!next) throw new Error('choice failed');
      attempt = next;
    } else if (node.kind === 'feedback') {
      const next = advanceToSafeAction(attempt, scenario);
      if (!next) throw new Error('feedback advance failed');
      attempt = next;
    } else if (node.kind === 'safeAction') {
      const next = completeSafeAction(attempt, scenario, now++);
      if (!next) throw new Error('safe action failed');
      attempt = next;
    }
  }
  if (attempt.status !== 'completed') throw new Error('scenario did not complete');
  return attempt;
}

describe('P0-04/05 storage foundation', () => {
  it('persists attempt, events, preferences and active node together', async () => {
    const scenario = getScenario('S01')!;
    const attempt = beginAttempt(scenario, 100, 'persist');
    await repo.start(attempt);
    const selected = saved(await repo.mutateActive(
      attempt,
      (current) => selectChoice(current, scenario, 's01-a', 101),
    ));
    expect(selected.nodeId).toBe('s01-a-feedback');

    const preferences = { ...DEFAULT_PREFERENCES, familyMode: true, highContrast: true, speechRate: 1.2 };
    await repo.savePreferences(preferences);
    const loaded = await repo.load();
    expect(loaded.activeAttempt?.events).toHaveLength(1);
    expect(loaded.attempts[0].events[0].choiceId).toBe('s01-a');
    expect(loaded.preferences).toEqual(preferences);
    expect(loaded.quarantinedIds).toEqual([]);
    expect(await db.preferences.get('user')).toEqual({ key: 'user', value: preferences });
  });

  it('serializes same-node competing writes so only one choice is accepted', async () => {
    const scenario = getScenario('S01')!;
    const attempt = beginAttempt(scenario, 100, 'race');
    await repo.start(attempt);
    const [first, second] = await Promise.all([
      repo.mutateActive(attempt, (current) => selectChoice(current, scenario, 's01-a', 101)),
      repo.mutateActive(attempt, (current) => selectChoice(current, scenario, 's01-b', 101)),
    ]);
    expect([first.status, second.status].sort()).toEqual(['conflict', 'saved']);
    expect((await repo.load()).attempts[0].events).toHaveLength(1);
  });

  it('rejects a stale expected revision', async () => {
    const scenario = getScenario('S01')!;
    const attempt = beginAttempt(scenario, 100, 'stale');
    await repo.start(attempt);
    saved(await repo.mutateActive(attempt, (current) => selectChoice(current, scenario, 's01-a', 101)));
    const result = await repo.mutateActive(
      attempt,
      (current) => selectChoice(current, scenario, 's01-b', 102),
    );
    expect(result).toEqual({ status: 'conflict' });
    expect((await repo.load()).attempts[0].events).toHaveLength(1);
  });

  it('rolls back the event when the attempt write fails', async () => {
    const scenario = getScenario('S01')!;
    const attempt = beginAttempt(scenario, 100, 'rollback');
    await repo.start(attempt);
    vi.spyOn(db.attempts, 'put').mockRejectedValueOnce(new Error('disk failure'));
    await expect(repo.mutateActive(
      attempt,
      (current) => selectChoice(current, scenario, 's01-a', 101),
    )).rejects.toThrow('disk failure');
    const loaded = await repo.load();
    expect(loaded.attempts[0].nodeId).toBe(scenario.startId);
    expect(loaded.attempts[0].events).toEqual([]);
  });

  it('propagates database open and read failures', async () => {
    db.close();
    vi.spyOn(db, 'open').mockRejectedValueOnce(new Error('open failure'));
    await expect(db.open()).rejects.toThrow('open failure');

    await db.open();
    vi.spyOn(db.attempts, 'toArray').mockRejectedValueOnce(new Error('read failure'));
    await expect(repo.load()).rejects.toThrow('read failure');
  });

  it('rolls back clear when a delete fails and leaves all records intact', async () => {
    const attempt = beginAttempt(getScenario('S01')!, 100, 'delete-failure');
    await repo.start(attempt);
    await repo.savePreferences({ ...DEFAULT_PREFERENCES, familyMode: true });
    const originalClear = db.attempts.clear.bind(db.attempts);
    vi.spyOn(db.attempts, 'clear').mockImplementationOnce(() => originalClear().then(() => {
      throw new Error('delete failure');
    }));

    await expect(repo.clear()).rejects.toThrow('delete failure');
    expect(await db.attempts.get(attempt.id)).toBeDefined();
    expect(await db.preferences.get('user')).toBeDefined();
    expect(await db.meta.get('activeAttempt')).toEqual({ key: 'activeAttempt', value: attempt.id });
  });

  it('keeps savePreferences failures observable and preserves the old value', async () => {
    const original = { ...DEFAULT_PREFERENCES, familyMode: false };
    await repo.savePreferences(original);
    vi.spyOn(db.preferences, 'put').mockRejectedValueOnce(new Error('preferences failure'));
    await expect(repo.savePreferences({ ...original, familyMode: true })).rejects.toThrow('preferences failure');
    expect((await repo.load()).preferences).toEqual(original);
  });

  it('atomically replaces the active attempt and marks the old one replaced', async () => {
    const scenario = getScenario('S01')!;
    const oldAttempt = beginAttempt(scenario, 100, 'old');
    const next = beginAttempt(scenario, 200, 'next', 'family');
    await repo.start(oldAttempt);
    const result = await repo.replaceActive(oldAttempt, next);
    expect(saved(result).id).toBe(next.id);

    const loaded = await repo.load();
    expect(loaded.activeAttempt?.id).toBe(next.id);
    expect(loaded.attempts.find((attempt) => attempt.id === oldAttempt.id)).toMatchObject({
      status: 'abandoned',
      exitReason: 'replaced',
    });
  });

  it('preserves the old active attempt when atomic replacement fails', async () => {
    const scenario = getScenario('S01')!;
    const oldAttempt = beginAttempt(scenario, 100, 'old-atomic');
    const next = beginAttempt(scenario, 200, 'next-atomic');
    await repo.start(oldAttempt);
    vi.spyOn(db.meta, 'put').mockRejectedValueOnce(new Error('replace failure'));

    await expect(repo.replaceActive(oldAttempt, next)).rejects.toThrow('replace failure');
    const loaded = await repo.load();
    expect(loaded.activeAttempt).toMatchObject({ id: oldAttempt.id, status: 'in_progress', revision: 0 });
    expect(loaded.attempts).toHaveLength(1);
    expect(await db.attempts.get(next.id)).toBeUndefined();
  });

  it('allows only one of two concurrent replacements', async () => {
    const scenario = getScenario('S01')!;
    const oldAttempt = beginAttempt(scenario, 100, 'old-concurrent');
    const firstNext = beginAttempt(scenario, 200, 'next-one');
    const secondNext = beginAttempt(scenario, 300, 'next-two');
    await repo.start(oldAttempt);

    const [first, second] = await Promise.all([
      repo.replaceActive(oldAttempt, firstNext),
      repo.replaceActive(oldAttempt, secondNext),
    ]);
    expect([first.status, second.status].sort()).toEqual(['conflict', 'saved']);
    const loaded = await repo.load();
    expect(loaded.attempts).toHaveLength(2);
    expect(loaded.attempts.find((attempt) => attempt.id === oldAttempt.id)?.status).toBe('abandoned');
    expect(loaded.activeAttempt?.id).toBe(first.status === 'saved' ? firstNext.id : secondNext.id);
  });

  it('isolates a corrupt record and retains a pointer to it', async () => {
    const valid = beginAttempt(getScenario('S01')!, 100, 'valid');
    await repo.start(valid);
    const corrupt = { id: 'corrupt', scenarioId: 'not-a-scenario' } as unknown as StoredAttempt;
    await db.attempts.put(corrupt);
    await db.meta.put({ key: 'activeAttempt', value: 'corrupt' });

    const loaded = await repo.load();
    expect(loaded.attempts.map((attempt) => attempt.id)).toEqual(['valid']);
    expect(loaded.quarantinedIds).toContain('corrupt');
    expect(loaded.activeAttempt).toBeNull();
    expect(await db.meta.get('activeAttempt')).toEqual({ key: 'activeAttempt', value: 'corrupt' });
    expect(await db.attempts.get('corrupt')).toEqual(corrupt);
  });

  it('clears a pointer only when its valid target is terminal', async () => {
    const attempt = beginAttempt(getScenario('S01')!, 100, 'terminal');
    const terminal: Attempt = { ...attempt, status: 'abandoned', exitReason: 'left' };
    await db.attempts.put(terminal as StoredAttempt);
    await db.meta.put({ key: 'activeAttempt', value: terminal.id });

    const loaded = await repo.load();
    expect(loaded.activeAttempt).toBeNull();
    expect(loaded.attempts[0].id).toBe(terminal.id);
    expect(loaded.quarantinedIds).toEqual([]);
    expect(await db.meta.get('activeAttempt')).toBeUndefined();
  });

  it('migrates v1 records without inventing a snapshot and defaults familyMode', async () => {
    const name = `silverguard-migration-${++sequence}`;
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      attempts: '&id, scenarioId, status, startedAt',
      preferences: '&key',
      meta: '&key',
    });
    const raw = {
      id: 'legacy',
      scenarioId: 'S01',
      scenarioVersion: 1,
      mode: 'learning',
      status: 'in_progress',
      nodeId: 's01-c1',
      events: [{
        id: 'legacy:1',
        nodeId: 's01-c1',
        choiceId: 's01-a',
        kind: 'choice',
        skills: ['protectSecrets', 'seekHelp'],
        safety: 'protective',
        at: 101,
      }],
      startedAt: 100,
    };
    await legacy.table('attempts').put(raw);
    await legacy.table('preferences').put({
      key: 'user',
      value: { fontScale: 'large', highContrast: false, speechRate: 0.9 },
    });
    await legacy.table('meta').put({ key: 'activeAttempt', value: 'legacy' });
    await legacy.close();

    const migrated = new SilverGuardDB(name);
    await migrated.open();
    const migratedRepo = new Repository(migrated);
    const stored = await migrated.attempts.get('legacy');
    expect(stored?.scenarioSnapshot).toBeNull();
    expect(stored?.legacyRaw).toEqual(raw);
    expect(stored?.revision).toBe(1);
    expect(stored?.events[0].seq).toBe(1);

    const loaded = await migratedRepo.load();
    expect(loaded.quarantinedIds).toEqual([]);
    expect(loaded.activeAttempt?.id).toBe('legacy');
    expect((loaded.activeAttempt as unknown as { scenarioSnapshot: unknown }).scenarioSnapshot).toBeNull();
    expect(loaded.preferences.familyMode).toBe(false);
    migratedRepo.close();
    await migrated.delete();
  });

  it('refuses to open a database created by a newer schema version', async () => {
    const name = `silverguard-future-${++sequence}`;
    const future = new Dexie(name);
    future.version(99).stores({
      attempts: '&id, scenarioId, status, startedAt',
      preferences: '&key',
      meta: '&key',
    });
    await future.open();
    await future.close();

    const newer = new SilverGuardDB(name);
    await expect(newer.open()).rejects.toThrow();
    newer.close();
    await Dexie.delete(name);
  });

  it('rejects new writes without a full scenario snapshot', async () => {
    const attempt = beginAttempt(getScenario('S01')!, 100, 'missing-snapshot');
    await expect(repo.start({
      ...attempt,
      scenarioSnapshot: null,
    } as unknown as Attempt)).rejects.toThrow('scenarioSnapshot');
  });

  it('rejects duplicate IDs, bad sequence metadata and invalid completion', () => {
    const attempt = beginAttempt(getScenario('S01')!, 100, 'invalid');
    const event = (id: string, seq: number, at: number): DecisionEvent => ({
      id,
      seq,
      nodeId: attempt.nodeId,
      kind: 'skip',
      skills: [],
      at,
    });
    expect(() => parseAttempt({
      ...attempt,
      revision: 2,
      events: [event('same', 1, 101), event('same', 2, 102)],
    })).toThrow();
    expect(() => parseAttempt({
      ...attempt,
      revision: 2,
      events: [event('one', 2, 101), event('two', 1, 102)],
    })).toThrow();
    expect(() => parseAttempt({ ...attempt, status: 'completed' })).toThrow();
  });

  it('rejects completed attempts without a safe action', () => {
    const completed = completedS01();
    const events = completed.events
      .filter((event) => event.kind !== 'safe_action')
      .map((event, index) => ({ ...event, seq: index + 1 }));
    expect(() => parseAttempt({
      ...completed,
      events,
      revision: events.length,
    })).toThrow(/safe_action/);
  });

  it('rejects a safe action related to a choice that leads elsewhere', () => {
    const completed = completedS01('bad-related');
    const events = completed.events.map((event, index) => index === completed.events.length - 1
      ? { ...event, relatedChoiceEventId: completed.events[0].id }
      : event);
    expect(() => parseAttempt({ ...completed, events })).toThrow(/related choice/);
  });

  it('rejects choice safety mismatches and retry on non-retry feedback', () => {
    const scenario = getScenario('S01')!;
    const selected = selectChoice(beginAttempt(scenario, 100, 'semantic'), scenario, 's01-a', 101)!;
    expect(() => parseAttempt({
      ...selected,
      events: selected.events.map((event) => ({ ...event, safety: 'needs_review' })),
    })).toThrow(/safety/);

    const retry: DecisionEvent = {
      id: 'semantic:2',
      seq: 2,
      nodeId: 's01-a-feedback',
      choiceId: 's01-a',
      kind: 'retry',
      skills: [],
      at: 102,
    };
    expect(() => parseAttempt({
      ...selected,
      revision: 2,
      events: [...selected.events, retry],
    })).toThrow(/retry/);
  });
});
