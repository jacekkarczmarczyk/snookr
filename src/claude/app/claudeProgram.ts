import { invoke } from '@tauri-apps/api/core';
import { texts } from '../../texts/i18n';
import type { SettingsStore } from './claudeSettings';

/** Why Claude Code cannot be run, as src-tauri/src/claude.rs tells it */
type Problem = { kind: 'notInstalled' } | { kind: 'noFile' | 'notClaude'; path: string } | { kind: 'other'; words: string };

export interface InstalledClaude {
    path: string;
    version: string;
}

export interface ClaudeModel {
    /** As the settings keep it */
    value: string;
    name: string;
    description: string;
    /** An older one: not on the first list of Claude Code */
    more: boolean;
}

/** The problem in the words for the player */
export function problemWords(problem: unknown): string {
    const { problems } = texts().ui.appSettings;
    const known = typeof problem === 'object' && problem !== null && 'kind' in problem ? problem as Problem : null;
    switch (known?.kind) {
        case 'notInstalled': return problems.notInstalled;
        case 'noFile': return problems.noFile(known.path);
        case 'notClaude': return problems.notClaude(known.path);
        case 'other': return known.words;
        default: return String(problem);
    }
}

/** Where Claude Code is and which version; rejects with a problem (problemWords) */
export const findClaude = (program: string | null): Promise<InstalledClaude> => invoke('claude_find', { program });

/** The models of the account of the player, but the default one: that is one of the others */
export const claudeModels = async (program: string | null): Promise<ClaudeModel[]> => (await invoke<ClaudeModel[]>('claude_models', { program })).filter(({ value }) => value !== 'default');

/** The player shows the file; null when they give up */
export const chooseProgram = (): Promise<string | null> => invoke('program_choose');

/** The file of the settings in the folder of the app */
export const settingsFile: SettingsStore = {
    read: () => invoke('settings_read'),
    write: settings => invoke('settings_write', { settings }),
};
