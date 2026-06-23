import {
  DEFAULT_WORKSPACES,
  type UserPreferences,
} from '@domain/workspace';

export const PREFERENCES_SCHEMA_VERSION = 1;

export function defaultPreferences(): UserPreferences {
  return {
    schemaVersion: PREFERENCES_SCHEMA_VERSION,
    theme: 'dark',
    activeWorkspace: 'layout',
    workspaces: structuredClone(DEFAULT_WORKSPACES),
    transformOrientation: 'global',
    pivotMode: 'medianPoint',
    snapEnabled: false,
    snapModes: ['increment'],
    gridSize: 1,
    autosaveInterval: 120,
    recentProjects: [],
  };
}
