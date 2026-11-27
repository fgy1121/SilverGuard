import Dexie, { type Table } from 'dexie';
import { z } from 'zod';
import { DEFAULT_PREFERENCES, SKILL_IDS, type Attempt, type Preferences } from '../core/types';

export const SCHEMA_VERSION = 1;
const skillSchema = z.enum(SKILL_IDS);
export const DecisionEventSchema = z.object({
  id: z.string().min(1), nodeId: z.string().min(1), choiceId: z.string().optional(),
  kind: z.enum(['choice', 'safe_action', 'skip']), skills: z.array(skillSchema),
  safety: z.enum(['protective', 'needs_review', 'uncertain']).optional(), at: z.number().finite().nonnegative(),
}).strict();
export const AttemptSchema = z.object({
  id: z.string().min(1), scenarioId: z.string().regex(/^S\d{2}$/), scenarioVersion: z.number().int().positive(),
  mode: z.literal('learning'), status: z.enum(['in_progress', 'completed', 'abandoned']), nodeId: z.string().min(1),
  events: z.array(DecisionEventSchema), startedAt: z.number().finite().nonnegative(), completedAt: z.number().finite().nonnegative().optional(),
  exitReason: z.enum(['left', 'skipped', 'replaced']).optional(),
}).strict().superRefine((attempt, context) => {
  const eventIds = new Set<string>();
  attempt.events.forEach((event, index) => {
    if (eventIds.has(event.id)) context.addIssue({ code: 'custom', message: `duplicate event ${event.id}`, path: ['events', index] });
    eventIds.add(event.id);
    if (event.at < attempt.startedAt) context.addIssue({ code: 'custom', message: 'event precedes attempt', path: ['events', index, 'at'] });
  });
  if (attempt.status === 'completed' && !attempt.completedAt) context.addIssue({ code: 'custom', message: 'completedAt required', path: ['completedAt'] });
  if (attempt.status === 'in_progress' && attempt.completedAt) context.addIssue({ code: 'custom', message: 'in-progress attempt has completedAt', path: ['completedAt'] });
});
export const PreferencesSchema = z.object({
  fontScale: z.enum(['large', 'extraLarge', 'largest']), highContrast: z.boolean(), speechRate: z.number().min(0.5).max(1.5),
}).strict();

export class SilverGuardDB extends Dexie {
  attempts!: Table<Attempt, string>;
  preferences!: Table<Preferences, string>;
  meta!: Table<{ key: string; value: string }, string>;

  constructor(name = 'silverguard') {
    super(name);
    this.version(SCHEMA_VERSION).stores({
      attempts: '&id, scenarioId, status, startedAt',
      preferences: '&key',
      meta: '&key',
    });
  }
}

export interface Snapshot {
  attempts: Attempt[];
  preferences: Preferences;
  activeAttempt: Attempt | null;
}

export function parseAttempt(value: unknown): Attempt {
  return AttemptSchema.parse(value);
}
export function parsePreferences(value: unknown): Preferences {
  return PreferencesSchema.parse(value);
}
export const fallbackPreferences = () => ({ ...DEFAULT_PREFERENCES });
