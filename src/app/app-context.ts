import { createContext } from 'react';
import type { Attempt, Preferences } from '../core/types';

export interface Snapshot {
  attempts: Attempt[];
  preferences: Preferences;
  activeAttempt: Attempt | null;
  quarantinedIds: string[];
}

export type StorageMode = 'persistent' | 'temporary';
export type SaveResult = 'persisted' | 'temporary';

export interface AppContextValue extends Snapshot {
  ready: boolean;
  storageMode: StorageMode;
  storageAvailable: boolean;
  storageMessage: string;
  startScenario: (scenarioId: string, options?: { restart?: boolean }) => Promise<Attempt>;
  choose: (choiceId: string) => Promise<void>;
  advanceToSafeAction: () => Promise<void>;
  performSafeAction: () => Promise<void>;
  retry: () => Promise<void>;
  skip: () => Promise<void>;
  updatePreferences: (preferences: Preferences) => Promise<SaveResult>;
  clearData: () => Promise<SaveResult>;
}

export const AppContext = createContext<AppContextValue | null>(null);
