import Dexie, { type Table } from 'dexie';
import { z } from 'zod';
import {
  DEFAULT_PREFERENCES,
  SKILL_IDS,
  type Attempt,
  type Preferences,
  type Scenario,
} from '../core/types';

export const SCHEMA_VERSION = 3;

const skillSchema = z.enum(SKILL_IDS);
const safetySchema = z.enum(['protective', 'needs_review', 'uncertain']);
const nonEmptyString = z.string().min(1);

const baseNodeShape = {
  id: nonEmptyString,
  text: z.string(),
  skills: z.array(skillSchema),
};

const ChoiceNodeSchema = z.object({
  ...baseNodeShape,
  kind: z.literal('choice'),
  choices: z.array(z.object({
    id: nonEmptyString,
    label: z.string(),
    safety: safetySchema,
    skills: z.array(skillSchema),
    feedback: z.string(),
    nextId: nonEmptyString,
  }).strict()),
}).strict();

const FeedbackNodeSchema = z.object({
  ...baseNodeShape,
  kind: z.literal('feedback'),
  choiceId: nonEmptyString,
  safeActionId: nonEmptyString,
  retry: z.boolean(),
}).strict();

const SafeActionNodeSchema = z.object({
  ...baseNodeShape,
  kind: z.literal('safeAction'),
  actionLabel: z.string(),
  steps: z.array(z.string()).optional(),
  simulation: z.enum(['checklist', 'contact', 'screenShare']).optional(),
  ordered: z.boolean().optional(),
  nextId: nonEmptyString,
}).strict();

const SummaryNodeSchema = z.object({
  ...baseNodeShape,
  kind: z.literal('summary'),
}).strict();

const TrainingNodeSchema = z.discriminatedUnion('kind', [
  ChoiceNodeSchema,
  FeedbackNodeSchema,
  SafeActionNodeSchema,
  SummaryNodeSchema,
]);

export const ScenarioSchema = z.object({
  id: z.string().regex(/^S\d{2}$/),
  version: z.number().int().positive(),
  title: z.string(),
  theme: z.string(),
  description: z.string(),
  startId: nonEmptyString,
  nodes: z.array(TrainingNodeSchema),
  skills: z.array(skillSchema),
  sourceIds: z.array(z.string()),
}).strict().superRefine((scenario, context) => {
  const nodeById = new Map(scenario.nodes.map((node) => [node.id, node]));

  scenario.nodes.forEach((node, index) => {
    if (nodeById.has(node.id) && scenario.nodes.findIndex((candidate) => candidate.id === node.id) !== index) {
      context.addIssue({ code: 'custom', message: `duplicate node ${node.id}`, path: ['nodes', index, 'id'] });
    }
  });

  if (!nodeById.has(scenario.startId)) {
    context.addIssue({ code: 'custom', message: 'startId does not reference a node', path: ['startId'] });
  }

  scenario.nodes.forEach((node, nodeIndex) => {
    if (node.kind === 'choice') {
      const choiceIds = new Set<string>();
      node.choices.forEach((choice, choiceIndex) => {
        if (choiceIds.has(choice.id)) {
          context.addIssue({
            code: 'custom',
            message: `duplicate choice ${choice.id}`,
            path: ['nodes', nodeIndex, 'choices', choiceIndex, 'id'],
          });
        }
        choiceIds.add(choice.id);
        const target = nodeById.get(choice.nextId);
        if (target?.kind !== 'feedback' || target.choiceId !== choice.id) {
          context.addIssue({
            code: 'custom',
            message: 'choice nextId must reference its matching feedback node',
            path: ['nodes', nodeIndex, 'choices', choiceIndex, 'nextId'],
          });
        }
      });
    } else if (node.kind === 'feedback') {
      const parent = scenario.nodes.some((candidate) => candidate.kind === 'choice'
        && candidate.choices.some((choice) => choice.id === node.choiceId && choice.nextId === node.id));
      if (!parent) {
        context.addIssue({
          code: 'custom',
          message: 'feedback choiceId must reference a choice leading to this node',
          path: ['nodes', nodeIndex, 'choiceId'],
        });
      }
      if (nodeById.get(node.safeActionId)?.kind !== 'safeAction') {
        context.addIssue({
          code: 'custom',
          message: 'feedback safeActionId must reference a safe action',
          path: ['nodes', nodeIndex, 'safeActionId'],
        });
      }
    } else if (node.kind === 'safeAction' && !nodeById.has(node.nextId)) {
      context.addIssue({
        code: 'custom',
        message: 'safe action nextId must reference a node',
        path: ['nodes', nodeIndex, 'nextId'],
      });
    }
  });
});

export const DecisionEventSchema = z.object({
  id: nonEmptyString,
  seq: z.number().int().positive(),
  nodeId: nonEmptyString,
  choiceId: nonEmptyString.optional(),
  kind: z.enum(['choice', 'safe_action', 'skip', 'retry']),
  skills: z.array(skillSchema),
  safety: safetySchema.optional(),
  relatedChoiceEventId: nonEmptyString.optional(),
  at: z.number().finite().nonnegative(),
}).strict();

const StoredAttemptShape = z.object({
  id: nonEmptyString,
  scenarioId: z.string().regex(/^S\d{2}$/),
  scenarioVersion: z.number().int().positive(),
  scenarioSnapshot: ScenarioSchema.nullable(),
  mode: z.enum(['learning', 'family']),
  status: z.enum(['in_progress', 'completed', 'abandoned']),
  nodeId: nonEmptyString,
  revision: z.number().int().nonnegative(),
  stateVersion: z.number().int().nonnegative(),
  events: z.array(DecisionEventSchema),
  startedAt: z.number().finite().nonnegative(),
  completedAt: z.number().finite().nonnegative().optional(),
  exitReason: z.enum(['left', 'skipped', 'replaced']).optional(),
  legacyRaw: z.unknown().optional(),
}).strict();

function sameSkills(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((skill, index) => skill === right[index]);
}

export const AttemptSchema = StoredAttemptShape.superRefine((attempt, context) => {
  const eventIds = new Set<string>();
  let previousAt = attempt.startedAt;

  attempt.events.forEach((event, index) => {
    if (eventIds.has(event.id)) {
      context.addIssue({ code: 'custom', message: `duplicate event ${event.id}`, path: ['events', index, 'id'] });
    }
    eventIds.add(event.id);

    if (event.seq !== index + 1) {
      context.addIssue({
        code: 'custom',
        message: `event seq must be ${index + 1}`,
        path: ['events', index, 'seq'],
      });
    }
    if (event.at < previousAt) {
      context.addIssue({ code: 'custom', message: 'event times must be nondecreasing', path: ['events', index, 'at'] });
    }
    previousAt = event.at;
  });

  if (attempt.revision !== attempt.events.length) {
    context.addIssue({ code: 'custom', message: 'revision must equal events.length', path: ['revision'] });
  }
  if (attempt.stateVersion < attempt.revision) {
    context.addIssue({ code: 'custom', message: 'stateVersion cannot be lower than the event count', path: ['stateVersion'] });
  }

  if (attempt.status === 'completed') {
    if (attempt.completedAt === undefined) {
      context.addIssue({ code: 'custom', message: 'completedAt required', path: ['completedAt'] });
    } else if (attempt.events.length > 0 && attempt.completedAt < attempt.events[attempt.events.length - 1].at) {
      context.addIssue({ code: 'custom', message: 'completedAt precedes the last event', path: ['completedAt'] });
    }
    if (attempt.exitReason !== undefined) {
      context.addIssue({ code: 'custom', message: 'completed attempt cannot have exitReason', path: ['exitReason'] });
    }
    if (!attempt.events.some((event) => event.kind === 'safe_action')) {
      context.addIssue({ code: 'custom', message: 'completed attempt requires a safe_action', path: ['events'] });
    }
  } else if (attempt.status === 'abandoned') {
    if (attempt.exitReason === undefined) {
      context.addIssue({ code: 'custom', message: 'abandoned attempt requires exitReason', path: ['exitReason'] });
    }
    if (attempt.completedAt !== undefined) {
      context.addIssue({ code: 'custom', message: 'abandoned attempt cannot have completedAt', path: ['completedAt'] });
    }
  } else {
    if (attempt.completedAt !== undefined) {
      context.addIssue({ code: 'custom', message: 'in-progress attempt has completedAt', path: ['completedAt'] });
    }
    if (attempt.exitReason !== undefined) {
      context.addIssue({ code: 'custom', message: 'in-progress attempt has exitReason', path: ['exitReason'] });
    }
  }

  if (attempt.scenarioSnapshot === null) {
    if (attempt.legacyRaw === undefined) {
      context.addIssue({ code: 'custom', message: 'legacy attempt requires legacyRaw', path: ['legacyRaw'] });
    }
    return;
  }

  const scenario = attempt.scenarioSnapshot;
  if (attempt.scenarioId !== scenario.id || attempt.scenarioVersion !== scenario.version) {
    context.addIssue({ code: 'custom', message: 'attempt scenario identity does not match snapshot', path: ['scenarioSnapshot'] });
  }

  const nodeById = new Map(scenario.nodes.map((node) => [node.id, node]));
  if (!nodeById.has(attempt.nodeId)) {
    context.addIssue({ code: 'custom', message: 'attempt nodeId is not in snapshot', path: ['nodeId'] });
  }
  if (attempt.status === 'completed' && nodeById.get(attempt.nodeId)?.kind !== 'summary') {
    context.addIssue({ code: 'custom', message: 'completed attempt must be on a summary node', path: ['nodeId'] });
  }

  const eventById = new Map(attempt.events.map((event) => [event.id, event]));
  attempt.events.forEach((event, index) => {
    const node = nodeById.get(event.nodeId);
    if (!node) {
      context.addIssue({
        code: 'custom',
        message: 'event nodeId is not in snapshot',
        path: ['events', index, 'nodeId'],
      });
      return;
    }

    if (event.kind === 'choice') {
      if (node.kind !== 'choice' || !event.choiceId) {
        context.addIssue({
          code: 'custom',
          message: 'choice event must reference a choice node and choiceId',
          path: ['events', index],
        });
        return;
      }
      const choice = node.choices.find((candidate) => candidate.id === event.choiceId);
      if (!choice) {
        context.addIssue({
          code: 'custom',
          message: 'choice event choiceId is not in snapshot',
          path: ['events', index, 'choiceId'],
        });
        return;
      }
      if (event.safety !== choice.safety) {
        context.addIssue({
          code: 'custom',
          message: 'choice event safety does not match snapshot',
          path: ['events', index, 'safety'],
        });
      }
      if (!sameSkills(event.skills, choice.skills)) {
        context.addIssue({
          code: 'custom',
          message: 'choice event skills do not match snapshot',
          path: ['events', index, 'skills'],
        });
      }
      if (event.relatedChoiceEventId !== undefined) {
        context.addIssue({
          code: 'custom',
          message: 'choice event cannot have relatedChoiceEventId',
          path: ['events', index, 'relatedChoiceEventId'],
        });
      }
      return;
    }

    if (event.kind === 'safe_action') {
      if (node.kind !== 'safeAction') {
        context.addIssue({
          code: 'custom',
          message: 'safe_action event must reference a safe action node',
          path: ['events', index, 'nodeId'],
        });
        return;
      }
      if (!sameSkills(event.skills, node.skills)) {
        context.addIssue({
          code: 'custom',
          message: 'safe_action event skills do not match snapshot',
          path: ['events', index, 'skills'],
        });
      }
      if (event.choiceId !== undefined || event.safety !== undefined) {
        context.addIssue({
          code: 'custom',
          message: 'safe_action event cannot have choiceId or safety',
          path: ['events', index],
        });
      }
      if (!event.relatedChoiceEventId) {
        context.addIssue({
          code: 'custom',
          message: 'safe_action event requires relatedChoiceEventId',
          path: ['events', index, 'relatedChoiceEventId'],
        });
        return;
      }
      const related = eventById.get(event.relatedChoiceEventId);
      const relatedIndex = attempt.events.findIndex((candidate) => candidate.id === event.relatedChoiceEventId);
      if (!related || relatedIndex < 0 || relatedIndex >= index || related.kind !== 'choice' || !related.choiceId) {
        context.addIssue({
          code: 'custom',
          message: 'relatedChoiceEventId must reference an earlier choice event',
          path: ['events', index, 'relatedChoiceEventId'],
        });
        return;
      }
      const relatedNode = nodeById.get(related.nodeId);
      const relatedChoice = relatedNode?.kind === 'choice'
        ? relatedNode.choices.find((choice) => choice.id === related.choiceId)
        : undefined;
      const feedback = relatedChoice ? nodeById.get(relatedChoice.nextId) : undefined;
      if (feedback?.kind !== 'feedback' || feedback.safeActionId !== node.id) {
        context.addIssue({
          code: 'custom',
          message: 'related choice does not lead through feedback to this safe action',
          path: ['events', index, 'relatedChoiceEventId'],
        });
      }
      return;
    }

    if (event.kind === 'retry') {
      if (node.kind !== 'feedback' || !node.retry || event.choiceId !== node.choiceId) {
        context.addIssue({
          code: 'custom',
          message: 'retry event is only valid on matching retry feedback',
          path: ['events', index],
        });
      }
      if (event.skills.length > 0 || event.safety !== undefined || event.relatedChoiceEventId !== undefined) {
        context.addIssue({
          code: 'custom',
          message: 'retry event has invalid metadata',
          path: ['events', index],
        });
      }
      return;
    }

    if (event.choiceId !== undefined || event.safety !== undefined || event.relatedChoiceEventId !== undefined) {
      context.addIssue({
        code: 'custom',
        message: 'skip event cannot have choice metadata',
        path: ['events', index],
      });
    }
  });

  let replayNodeId = scenario.startId;
  let pendingChoiceEventId: string | undefined;
  const advanceImplicitFeedback = () => {
    const current = nodeById.get(replayNodeId);
    if (current?.kind === 'feedback' && !current.retry) replayNodeId = current.safeActionId;
  };

  attempt.events.forEach((event, index) => {
    if (event.kind === 'safe_action') advanceImplicitFeedback();
    const node = nodeById.get(replayNodeId);
    if (!node) {
      context.addIssue({ code: 'custom', message: 'event path leaves the scenario snapshot', path: ['events', index, 'nodeId'] });
      return;
    }
    if (event.kind === 'skip') {
      if (event.nodeId !== replayNodeId) {
        context.addIssue({ code: 'custom', message: 'skip event does not match the replayed node', path: ['events', index, 'nodeId'] });
      }
      return;
    }
    if (event.kind === 'choice') {
      const choice = node.kind === 'choice' ? node.choices.find((item) => item.id === event.choiceId) : undefined;
      if (node.kind !== 'choice' || event.nodeId !== replayNodeId || !choice) {
        context.addIssue({ code: 'custom', message: 'choice event is not valid at the replayed node', path: ['events', index] });
        return;
      }
      pendingChoiceEventId = event.id;
      replayNodeId = choice.nextId;
      return;
    }
    if (event.kind === 'retry') {
      const parent = scenario.nodes.find((item) => item.kind === 'choice' && item.choices.some((choice) => choice.nextId === replayNodeId));
      if (node.kind !== 'feedback' || !node.retry || event.nodeId !== replayNodeId || !parent) {
        context.addIssue({ code: 'custom', message: 'retry event is not valid at the replayed node', path: ['events', index] });
        return;
      }
      pendingChoiceEventId = undefined;
      replayNodeId = parent.id;
      return;
    }
    if (node.kind !== 'safeAction' || event.nodeId !== replayNodeId || event.relatedChoiceEventId !== pendingChoiceEventId) {
      context.addIssue({ code: 'custom', message: 'safe action is not linked to the current pending choice', path: ['events', index] });
      return;
    }
    pendingChoiceEventId = undefined;
    replayNodeId = node.nextId;
  });

  const replayedNode = nodeById.get(replayNodeId);
  const implicitAdvanceMatches = replayedNode?.kind === 'feedback' && !replayedNode.retry
    && replayedNode.safeActionId === attempt.nodeId;
  if (replayNodeId !== attempt.nodeId && !implicitAdvanceMatches) {
    context.addIssue({ code: 'custom', message: 'attempt nodeId does not match the replayed event path', path: ['nodeId'] });
  }
  if (attempt.status === 'completed' && nodeById.get(replayNodeId)?.kind !== 'summary') {
    context.addIssue({ code: 'custom', message: 'completed event path does not reach a summary', path: ['events'] });
  }
});

export const PreferencesSchema = z.object({
  fontScale: z.enum(['large', 'extraLarge', 'largest']),
  highContrast: z.boolean(),
  speechRate: z.number().min(0.5).max(1.5),
  familyMode: z.boolean().default(false),
}).strict();

export type StoredAttempt = Omit<Attempt, 'scenarioSnapshot'> & {
  scenarioSnapshot: Scenario | null;
  legacyRaw?: unknown;
};

export class SilverGuardDB extends Dexie {
  attempts!: Table<StoredAttempt, string>;
  preferences!: Table<{ key: string; value: Preferences }, string>;
  meta!: Table<{ key: string; value: string }, string>;

  constructor(name = 'silverguard') {
    super(name);
    this.version(1).stores({
      attempts: '&id, scenarioId, status, startedAt',
      preferences: '&key',
      meta: '&key',
    });
    this.version(2).stores({
      attempts: '&id, scenarioId, status, startedAt',
      preferences: '&key',
      meta: '&key',
    }).upgrade(async (transaction) => {
      await transaction.table('attempts').toCollection().modify((attempt) => {
        const legacyRaw = structuredClone(attempt);
        const events = Array.isArray(attempt.events) ? attempt.events : [];
        attempt.events = events.map((event: unknown, index: number) => {
          const source = event && typeof event === 'object' ? event as Record<string, unknown> : {};
          return {
            ...source,
            seq: typeof source.seq === 'number' ? source.seq : index + 1,
          };
        });
        attempt.revision = typeof attempt.revision === 'number' ? attempt.revision : events.length;
        attempt.stateVersion = attempt.revision;
        attempt.scenarioSnapshot = null;
        attempt.legacyRaw = legacyRaw;
      });
      await transaction.table('preferences').toCollection().modify((preferences) => {
        if (preferences.key === 'user' && preferences.value && typeof preferences.value === 'object') {
          if (typeof preferences.value.familyMode !== 'boolean') preferences.value.familyMode = false;
        }
      });
    });
    this.version(SCHEMA_VERSION).stores({
      attempts: '&id, scenarioId, status, startedAt',
      preferences: '&key',
      meta: '&key',
    }).upgrade(async (transaction) => {
      await transaction.table('attempts').toCollection().modify((attempt) => {
        const events = Array.isArray(attempt.events) ? attempt.events : [];
        if (!Number.isInteger(attempt.stateVersion)) attempt.stateVersion = events.length;
        if (attempt.stateVersion < events.length) attempt.stateVersion = events.length;
      });
    });
  }

  open(): ReturnType<Dexie['open']> {
    const inspection = typeof indexedDB === 'undefined'
      ? Dexie.Promise.resolve(0)
      : new Dexie.Promise<number>((resolve, reject) => {
        const request = indexedDB.open(this.name);
        request.onupgradeneeded = () => undefined;
        request.onsuccess = () => {
          const database = request.result;
          const currentVersion = database.version;
          database.close();
          resolve(currentVersion);
        };
        request.onerror = () => reject(request.error ?? new Error('Unable to inspect database version'));
        request.onblocked = () => reject(new Error('Database version inspection was blocked'));
      });
    return inspection.then((version) => {
      // Dexie encodes schema versions in IndexedDB using a factor of ten.
      if (version > SCHEMA_VERSION * 10) {
        throw new Error(`Database schema version ${version / 10} is newer than supported version ${SCHEMA_VERSION}`);
      }
      return super.open();
    });
  }
}

export interface Snapshot {
  attempts: Attempt[];
  preferences: Preferences;
  activeAttempt: Attempt | null;
  quarantinedIds: string[];
}

/**
 * Parses both current records and migrated legacy records. The core Attempt type
 * intentionally remains non-null for application code; legacy records retain a
 * null snapshot and legacyRaw at runtime until the caller replaces them.
 */
export function parseAttempt(value: unknown): Attempt {
  return AttemptSchema.parse(value) as unknown as Attempt;
}

export function parsePreferences(value: unknown): Preferences {
  return PreferencesSchema.parse(value);
}

export const fallbackPreferences = (): Preferences => ({ ...DEFAULT_PREFERENCES });
