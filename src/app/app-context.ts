import { createContext } from 'react';
import type { Attempt, Preferences } from '../core/types';

export interface Snapshot {
  attempts: Attempt[];
  preferences: Preferences;
  activeAttempt: Attempt | null;
}

export interface AppContextValue extends Snapshot {
  ready: boolean;
  storageAvailable: boolean;
  storageMessage: string;
  startScenario: (scenarioId: string) => Promise<Attempt>;
  choose: (choiceId: string) => Promise<void>;
  performSafeAction: () => Promise<void>;
  retry: () => Promise<void>;
  skip: () => Promise<void>;
  updatePreferences: (preferences: Preferences) => Promise<void>;
  clearData: () => Promise<void>;
}

export const AppContext = createContext<AppContextValue | null>(null);
