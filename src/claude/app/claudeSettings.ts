import { reactive, watch } from 'vue';

/** How the game runs Claude by itself (SNKR-182, SNKR-183). Remembered in localStorage. */
export interface ClaudeSettings {
    /** The model of the players and of the commentator, as Claude Code knows them (an alias or a full name) */
    playerModel: string;
    commentatorModel: string;
    /** The match is commentated */
    commentary: boolean;
}

export const CLAUDE_STORAGE_KEY = 'snookr.claude';

const DEFAULTS: ClaudeSettings = { playerModel: 'sonnet', commentatorModel: 'sonnet', commentary: false };

const isModel = (value: unknown): value is string => typeof value === 'string' && /^[\w.[\]-]+$/.test(value);

/** The settings remembered, the defaults for what is missing or not valid */
export function loadClaudeSettings(storage?: Pick<Storage, 'getItem'>): ClaudeSettings {
    try {
        const saved = JSON.parse((storage ?? localStorage).getItem(CLAUDE_STORAGE_KEY) ?? '{}') as Partial<Record<keyof ClaudeSettings, unknown>> | null;
        return {
            playerModel: isModel(saved?.playerModel) ? saved.playerModel : DEFAULTS.playerModel,
            commentatorModel: isModel(saved?.commentatorModel) ? saved.commentatorModel : DEFAULTS.commentatorModel,
            commentary: typeof saved?.commentary === 'boolean' ? saved.commentary : DEFAULTS.commentary,
        };
    } catch {
        return { ...DEFAULTS };
    }
}

export const claudeSettings: ClaudeSettings = reactive(loadClaudeSettings());

watch(claudeSettings, value => {
    try {
        localStorage.setItem(CLAUDE_STORAGE_KEY, JSON.stringify(value));
    } catch {
        // storage not available - the settings are kept only for this page load
    }
});
