import type { SilverGuardDB, Snapshot } from './schema';
import { fallbackPreferences, parseAttempt, parsePreferences } from './schema';
import type { Attempt, Preferences } from '../core/types';

type Transform = (attempt: Attempt) => Attempt | null;

export class Repository {
  private channel: BroadcastChannel | null = null;

  constructor(private db: SilverGuardDB) {
    if ('BroadcastChannel' in globalThis) {
      this.channel = new BroadcastChannel('silverguard-data-v1');
    }
  }

  subscribe(listener: () => void) {
    if (this.channel) {
      this.channel.addEventListener('message', listener);
      return () => this.channel?.removeEventListener('message', listener);
    }
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }

  async load(): Promise<Snapshot> {
    const [attempts, preferences, active] = await Promise.all([
      this.db.attempts.orderBy('startedAt').toArray(),
      this.db.preferences.get('user'),
      this.db.meta.get('activeAttempt'),
    ]);
    let activeAttempt: Attempt | null = null;
    if (active) {
      const candidate = attempts.find((attempt) => attempt.id === active.value);
      if (candidate?.status === 'in_progress') activeAttempt = parseAttempt(candidate);
      else await this.db.meta.delete('activeAttempt');
    }
    return {
      attempts: attempts.map(parseAttempt).sort((a, b) => a.startedAt - b.startedAt),
      preferences: preferences ? parsePreferences(preferences) : fallbackPreferences(),
      activeAttempt,
    };
  }

  async savePreferences(preferences: Preferences): Promise<void> {
    const valid = parsePreferences(preferences);
    await this.db.preferences.put(valid, 'user');
    this.channel?.postMessage('changed');
  }

  async start(attempt: Attempt): Promise<void> {
    const valid = parseAttempt(attempt);
    await this.db.transaction('rw', this.db.attempts, this.db.meta, async () => {
      const active = await this.db.meta.get('activeAttempt');
      if (active) {
        const current = await this.db.attempts.get(active.value);
        if (current?.status === 'in_progress') throw new Error('已有未完成的练习');
      }
      await this.db.attempts.put(valid);
      await this.db.meta.put({ key: 'activeAttempt', value: valid.id });
    });
    this.channel?.postMessage('changed');
  }

  async mutateActive(expectedId: string, transform: Transform): Promise<Attempt | null> {
    let changed: Attempt | null = null;
    await this.db.transaction('rw', this.db.attempts, this.db.meta, async () => {
      const active = await this.db.meta.get('activeAttempt');
      if (active?.value !== expectedId) return;
      const current = await this.db.attempts.get(expectedId);
      if (!current || current.status !== 'in_progress') return;
      const next = transform(parseAttempt(current));
      if (!next) return;
      const valid = parseAttempt(next);
      await this.db.attempts.put(valid);
      changed = valid;
      if (valid.status !== 'in_progress') await this.db.meta.delete('activeAttempt');
    });
    if (changed) this.channel?.postMessage('changed');
    return changed;
  }

  async finishActive(expectedId: string, transform: Transform): Promise<Attempt | null> {
    return this.mutateActive(expectedId, transform);
  }

  async clear(): Promise<void> {
    await this.db.transaction('rw', this.db.attempts, this.db.preferences, this.db.meta, async () => {
      await Promise.all([this.db.attempts.clear(), this.db.preferences.clear(), this.db.meta.clear()]);
    });
    this.channel?.postMessage('changed');
  }

  close() {
    this.channel?.close();
    this.db.close();
  }
}
