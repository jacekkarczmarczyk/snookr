import { reactive, watch } from 'vue';

/** How the desktop app runs Claude (SNKR-182, SNKR-183). Kept in a file by the app. */
export interface ClaudeSettings {
    /** Where Claude Code is; null: the app finds it by itself */
    program: string | null;
    /** The model of the players and of the commentator, as Claude Code knows them (an alias or a full name) */
    playerModel: string;
    commentatorModel: string;
    /** The match is commentated */
    commentary: boolean;
}

/** Where the settings are kept */
export interface SettingsStore {
    read(): Promise<unknown>;
    write(settings: ClaudeSettings): Promise<unknown>;
}

const DEFAULTS: ClaudeSettings = { program: null, playerModel: 'sonnet', commentatorModel: 'sonnet', commentary: false };

const isModel = (value: unknown): value is string => typeof value === 'string' && /^[\w.[\]-]+$/.test(value);

/** The settings saved, the defaults for what is missing or not valid */
export function validSettings(saved: unknown): ClaudeSettings {
    const { program, playerModel, commentatorModel, commentary } = (saved ?? {}) as Partial<Record<keyof ClaudeSettings, unknown>>;
    return {
        program: typeof program === 'string' && program.trim() ? program : DEFAULTS.program,
        playerModel: isModel(playerModel) ? playerModel : DEFAULTS.playerModel,
        commentatorModel: isModel(commentatorModel) ? commentatorModel : DEFAULTS.commentatorModel,
        commentary: typeof commentary === 'boolean' ? commentary : DEFAULTS.commentary,
    };
}

export const claudeSettings: ClaudeSettings = reactive({ ...DEFAULTS });

/** Reads the settings and saves every change from then on */
export async function keepSettings(store: SettingsStore): Promise<void> {
    const failed = (error: unknown) => console.warn('Snookr: the settings:', error);
    Object.assign(claudeSettings, validSettings(await store.read().catch(failed)));
    // one after another: the last change is the one that stays
    let saving: Promise<unknown> = Promise.resolve();
    watch(claudeSettings, settings => {
        const now = { ...settings };
        saving = saving.then(() => store.write(now)).catch(failed);
    });
}
