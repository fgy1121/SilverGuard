import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SilverGuardDB, parseAttempt } from './schema';
import { Repository } from './repository';
import { beginAttempt, completeSafeAction, selectChoice } from '../core/training/engine';
import { getNode, getScenario } from '../content/scenarios';

let sequence = 0;
let db: SilverGuardDB;
let repo: Repository;

beforeEach(async () => {
  db = new SilverGuardDB(`silverguard-test-${++sequence}`);
  repo = new Repository(db);
  await db.open();
});

describe('U06/U11 IndexedDB repository', () => {
  it('persists attempt, events and active node together', async () => {
    const scenario = getScenario('S01')!;
    const attempt = beginAttempt(scenario, 100, 'persist');
    await repo.start(attempt);
    const selected = await repo.mutateActive(attempt.id, (current) => selectChoice(current, scenario, 's01-a', 101));
    expect(selected?.nodeId).toBe('s01-a-feedback');
    const loaded = await repo.load();
    expect(loaded.activeAttempt?.events).toHaveLength(1);
    expect(loaded.attempts[0].events[0].choiceId).toBe('s01-a');
  });

  it('serializes competing writes so only one choice is accepted', async () => {
    const scenario = getScenario('S01')!;
    const attempt = beginAttempt(scenario, 100, 'race');
    await repo.start(attempt);
    const [first, second] = await Promise.all([
      repo.mutateActive(attempt.id, (current) => selectChoice(current, scenario, 's01-a', 101)),
      repo.mutateActive(attempt.id, (current) => selectChoice(current, scenario, 's01-b', 101)),
    ]);
    expect(first).not.toBeNull();
    expect(second).toBeNull();
    expect((await repo.load()).attempts[0].events).toHaveLength(1);
  });

  it('rolls back the event when the attempt write fails', async () => {
    const scenario = getScenario('S01')!;
    const attempt = beginAttempt(scenario, 100, 'rollback');
    await repo.start(attempt);
    vi.spyOn(db.attempts, 'put').mockRejectedValueOnce(new Error('disk failure'));
    await expect(repo.mutateActive(attempt.id, (current) => selectChoice(current, scenario, 's01-a', 101))).rejects.toThrow('disk failure');
    const loaded = await repo.load();
    expect(loaded.attempts[0].nodeId).toBe(scenario.startId);
    expect(loaded.attempts[0].events).toEqual([]);
  });

  it('clears active pointer on completion and deletes all data', async () => {
    const scenario = getScenario('S01')!;
    let attempt = beginAttempt(scenario, 100, 'complete');
    await repo.start(attempt);
    attempt = (await repo.mutateActive(attempt.id, (current) => selectChoice(current, scenario, 's01-a', 101)))!;
    const node = getNode(scenario, attempt.nodeId)!;
    if (node.kind !== 'feedback') throw new Error('feedback required');
    await repo.mutateActive(attempt.id, (current) => ({ ...current, nodeId: node.safeActionId }));
    while (attempt.status === 'in_progress') {
      const currentNode = getNode(scenario, attempt.nodeId)!;
      if (currentNode.kind === 'choice') attempt = (await repo.mutateActive(attempt.id, (current) => selectChoice(current, scenario, currentNode.choices[0].id)))!;
      else if (currentNode.kind === 'feedback') attempt = (await repo.mutateActive(attempt.id, (current) => ({ ...current, nodeId: currentNode.safeActionId })))!;
      else if (currentNode.kind === 'safeAction') attempt = (await repo.mutateActive(attempt.id, (current) => completeSafeAction(current, scenario)))!;
    }
    expect((await repo.load()).activeAttempt).toBeNull();
    expect((await repo.load()).attempts[0].status).toBe('completed');
    await repo.clear();
    expect((await repo.load()).attempts).toEqual([]);
  });

  it('rejects duplicate event IDs and invalid completion metadata', () => {
    const attempt = beginAttempt(getScenario('S01')!, 100, 'invalid');
    const duplicate = { ...attempt, events: [{ id: 'same', nodeId: 'a', kind: 'choice' as const, skills: [], at: 101 }, { id: 'same', nodeId: 'b', kind: 'choice' as const, skills: [], at: 102 }] };
    expect(() => parseAttempt(duplicate)).toThrow();
    expect(() => parseAttempt({ ...attempt, status: 'completed' })).toThrow();
  });
});
