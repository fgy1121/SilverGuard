export const SKILL_IDS = [
  'protectSecrets', 'rejectRemoteAccess', 'verifyIdentity', 'avoidUnknownLinks',
  'pausePayment', 'verifyClaims', 'seekHelp',
] as const;

export type SkillId = typeof SKILL_IDS[number];
export type Safety = 'protective' | 'needs_review' | 'uncertain';
export type AttemptMode = 'learning' | 'family';
export type AttemptStatus = 'in_progress' | 'completed' | 'abandoned';

export interface Choice {
  id: string;
  label: string;
  safety: Safety;
  skills: SkillId[];
  feedback: string;
  nextId: string;
}

interface BaseNode { id: string; text: string; skills: SkillId[] }
export interface ChoiceNode extends BaseNode { kind: 'choice'; choices: Choice[] }
export interface FeedbackNode extends BaseNode {
  kind: 'feedback';
  choiceId: string;
  safeActionId: string;
  retry: boolean;
}
export interface SafeActionNode extends BaseNode {
  kind: 'safeAction';
  actionLabel: string;
  steps?: string[];
  simulation?: 'checklist' | 'contact' | 'screenShare';
  ordered?: boolean;
  nextId: string;
}
export interface SummaryNode extends BaseNode { kind: 'summary' }
export type TrainingNode = ChoiceNode | FeedbackNode | SafeActionNode | SummaryNode;

export interface Scenario {
  id: string;
  version: number;
  title: string;
  theme: string;
  description: string;
  startId: string;
  nodes: TrainingNode[];
  skills: SkillId[];
  sourceIds: string[];
}

export interface DecisionEvent {
  id: string;
  seq: number;
  nodeId: string;
  choiceId?: string;
  kind: 'choice' | 'safe_action' | 'skip' | 'retry';
  skills: SkillId[];
  safety?: Safety;
  relatedChoiceEventId?: string;
  at: number;
}

export interface Attempt {
  id: string;
  scenarioId: string;
  scenarioVersion: number;
  scenarioSnapshot: Scenario | null;
  legacyRaw?: unknown;
  mode: AttemptMode;
  status: AttemptStatus;
  nodeId: string;
  revision: number;
  stateVersion: number;
  events: DecisionEvent[];
  startedAt: number;
  completedAt?: number;
  exitReason?: 'left' | 'skipped' | 'replaced';
}

export type FontScale = 'large' | 'extraLarge' | 'largest';
export interface Preferences {
  fontScale: FontScale;
  highContrast: boolean;
  speechRate: number;
  familyMode: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = {
  fontScale: 'large',
  highContrast: false,
  speechRate: 0.9,
  familyMode: false,
};
