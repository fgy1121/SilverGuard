import type { SilverGuardDB, Snapshot, StoredAttempt } from './schema';
import { fallbackPreferences, parseAttempt, parsePreferences } from './schema';
import type { Attempt, Preferences } from '../core/types';

type Transform = (attempt: Attempt) => Attempt | null;
export type MutationResult =
  | { status: 'saved'; attempt: Attempt }
  | { status: 'conflict' }
  | { status: 'invalid'; message: string };

const SIGNAL_KEY = 'silverguard-data-v3-signal';

function parseWritableAttempt(value: unknown): Attempt {
  const stored = value as Partial<StoredAttempt> | null;
  if (!stored || stored.scenarioSnapshot == null || stored.legacyRaw !== undefined) {
    throw new Error('New attempts require a scenarioSnapshot and cannot contain legacyRaw');
  }
  return parseAttempt(value);
}

function quarantineId(value: unknown, index: number): string {
  if (value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && value.id) {
    return value.id;
  }
  return `invalid-attempt-${index}`;
}

export class Repository {
  private channel: BroadcastChannel | null = null;

  constructor(private db: SilverGuardDB) {
    try {
      if ('BroadcastChannel' in globalThis) this.channel = new BroadcastChannel('silverguard-data-v3');
    } catch {
      this.channel = null;
    }
  }

  subscribe(listener: () => void) {
    this.channel?.addEventListener('message', listener);
    window.addEventListener('storage', listener);
    return () => {
      this.channel?.removeEventListener('message', listener);
      window.removeEventListener('storage', listener);
    };
  }

  private notify() {
    try { this.channel?.postMessage('changed'); } catch { /* IndexedDB transactions remain authoritative. */ }
    try { localStorage.setItem(SIGNAL_KEY, `${Date.now()}:${Math.random()}`); } catch { /* Notification is best-effort. */ }
  }

  async load(): Promise<Snapshot> {
    let pointerChanged = false;
    const snapshot = await this.db.transaction(
      'rw',
      [this.db.attempts, this.db.preferences, this.db.meta],
      async (): Promise<Snapshot> => {
        const [records, preferences, active] = await Promise.all([
          this.db.attempts.toArray(),
          this.db.preferences.get('user'),
          this.db.meta.get('activeAttempt'),
        ]);
        const quarantinedIds: string[] = [];
        const attempts: Attempt[] = [];
        const validById = new Map<string, Attempt>();
        const rawById = new Map<string, StoredAttempt>();

        records.forEach((record, index) => {
          const id = quarantineId(record, index);
          if (typeof record?.id === 'string') rawById.set(record.id, record);
          try {
            const attempt = parseAttempt(record);
            attempts.push(attempt);
            validById.set(attempt.id, attempt);
          } catch {
            quarantinedIds.push(id);
          }
        });

        let activeAttempt: Attempt | null = null;
        if (active) {
          const target = validById.get(active.value);
          if (!rawById.has(active.value)) {
            await this.db.meta.delete('activeAttempt');
            pointerChanged = true;
          } else if (target && target.status !== 'in_progress') {
            await this.db.meta.delete('activeAttempt');
            pointerChanged = true;
          } else if (target) {
            activeAttempt = target;
          } else {
            await this.db.meta.delete('activeAttempt');
            pointerChanged = true;
          }
        }

        let parsedPreferences = fallbackPreferences();
        if (preferences) {
          try {
            parsedPreferences = parsePreferences(preferences.value);
          } catch {
            quarantinedIds.push(`preferences:${preferences.key}`);
          }
        }

        attempts.sort((left, right) => left.startedAt - right.startedAt);
        return { attempts, preferences: parsedPreferences, activeAttempt, quarantinedIds };
      },
    );
    if (pointerChanged) this.notify();
    return snapshot;
  }

  async savePreferences(preferences: Preferences): Promise<void> {
    const valid = parsePreferences(preferences);
    await this.db.preferences.put({ key: 'user', value: valid });
    this.notify();
  }

  async start(attempt: Attempt): Promise<void> {
    const result = await this.replaceActive(null, attempt);
    if (result.status !== 'saved') throw new Error(result.status === 'conflict' ? '已有未完成的练习' : result.message);
  }

  async replaceActive(expected: Attempt | null, next: Attempt): Promise<MutationResult> {
    const validNext = parseWritableAttempt(next);
    if (validNext.status !== 'in_progress') throw new Error('Replacement attempt must be in progress');

    const result = await this.db.transaction(
      'rw',
      [this.db.attempts, this.db.meta],
      async (): Promise<MutationResult> => {
        const active = await this.db.meta.get('activeAttempt');
        let current: Attempt | null = null;
        if (!expected) {
          if (active) return { status: 'conflict' };
        } else {
          if (active?.value !== expected.id) return { status: 'conflict' };
          const raw = await this.db.attempts.get(expected.id);
          if (!raw) return { status: 'conflict' };
          try {
            current = parseAttempt(raw);
          } catch {
            return { status: 'conflict' };
          }
          if (current.status !== 'in_progress' || current.revision !== expected.revision || current.stateVersion !== expected.stateVersion) {
            return { status: 'conflict' };
          }
          if (validNext.id === current.id) return { status: 'conflict' };
        }

        if (await this.db.attempts.get(validNext.id)) return { status: 'conflict' };
        if (current) {
          const abandoned = parseAttempt({
            ...current,
            status: 'abandoned',
            exitReason: 'replaced',
            stateVersion: current.stateVersion + 1,
            completedAt: undefined,
          });
          await this.db.attempts.put(abandoned as StoredAttempt);
        }
        await this.db.attempts.put(validNext as StoredAttempt);
        await this.db.meta.put({ key: 'activeAttempt', value: validNext.id });
        return { status: 'saved', attempt: validNext };
      },
    );
    if (result.status === 'saved') this.notify();
    return result;
  }

  async mutateActive(expected: Attempt, transform: Transform): Promise<MutationResult> {
    const result = await this.db.transaction(
      'rw',
      [this.db.attempts, this.db.meta],
      () => this.applyMutation(expected, transform),
    );
    if (result.status === 'saved') this.notify();
    return result;
  }

  async finishActive(expected: Attempt, transform: Transform): Promise<MutationResult>;
  async finishActive(expectedId: string, transform: Transform): Promise<Attempt | null>;
  async finishActive(
    expected: Attempt | string,
    transform: Transform,
  ): Promise<MutationResult | Attempt | null> {
    if (typeof expected !== 'string') return this.mutateActive(expected, transform);

    const result = await this.db.transaction(
      'rw',
      [this.db.attempts, this.db.meta],
      async (): Promise<MutationResult> => {
        const active = await this.db.meta.get('activeAttempt');
        if (active?.value !== expected) return { status: 'conflict' };
        const raw = await this.db.attempts.get(expected);
        if (!raw) return { status: 'conflict' };
        let current: Attempt;
        try {
          current = parseAttempt(raw);
        } catch {
          return { status: 'conflict' };
        }
        return this.applyMutation(current, transform);
      },
    );
    if (result.status === 'saved') this.notify();
    return result.status === 'saved' ? result.attempt : null;
  }

  private async applyMutation(expected: Attempt, transform: Transform): Promise<MutationResult> {
    const active = await this.db.meta.get('activeAttempt');
    if (active?.value !== expected.id) return { status: 'conflict' };
    const raw = await this.db.attempts.get(expected.id);
    if (!raw || raw.status !== 'in_progress') return { status: 'conflict' };

    let current: Attempt;
    try {
      current = parseAttempt(raw);
    } catch {
      return { status: 'conflict' };
    }
    if (current.revision !== expected.revision || current.stateVersion !== expected.stateVersion) return { status: 'conflict' };

    const transformed = transform(current);
    if (!transformed) return { status: 'invalid', message: '当前操作与练习状态不一致。' };
    if (transformed.id !== current.id) return { status: 'invalid', message: '练习编号不能改变。' };
    let next: Attempt;
    try {
      next = parseWritableAttempt(transformed);
    } catch (error) {
      return { status: 'invalid', message: error instanceof Error ? error.message : '本次操作没有形成有效的练习记录。' };
    }
    await this.db.attempts.put(next as StoredAttempt);
    if (next.status !== 'in_progress') await this.db.meta.delete('activeAttempt');
    return { status: 'saved', attempt: next };
  }

  async clear(): Promise<void> {
    await this.db.transaction(
      'rw',
      [this.db.attempts, this.db.preferences, this.db.meta],
      async () => {
        await this.db.attempts.clear();
        await this.db.preferences.clear();
        await this.db.meta.clear();
      },
    );
    this.notify();
  }

  close() {
    this.channel?.close();
    this.db.close();
  }
}
