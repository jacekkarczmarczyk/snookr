import { reactive, watch } from 'vue';

/** The settings of the desktop app (SNKR-183): how it runs Claude, where the replays go. Kept in a file by the app. */
export interface AppSettings {
    /** Where Claude Code is; null: the app finds it by itself */
    program: string | null;
    /** The model of the players and of the commentator, as Claude Code knows them (an alias or a full name) */
    playerModel: string;
    commentatorModel: string;
    /** The match is commentated */
    commentary: boolean;
    /** Where the replays are (SNKR-184); null: the folder of the game in the documents */
    replayFolder: string | null;
    /** Every match is saved by itself */
    saveReplays: boolean;
}

/** Where the settings are kept */
export interface SettingsStore {
    read(): Promise<unknown>;
    write(settings: AppSettings): Promise<unknown>;
}

const DEFAULTS: AppSettings = { program: null, playerModel: 'sonnet', commentatorModel: 'sonnet', commentary: false, replayFolder: null, saveReplays: false };

const isPath = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isModel = (value: unknown): value is string => typeof value === 'string' && /^[\w.[\]-]+$/.test(value);

/** The settings saved, the defaults for what is missing or not valid */
export function validSettings(saved: unknown): AppSettings {
    const { program, playerModel, commentatorModel, commentary, replayFolder, saveReplays } = (saved ?? {}) as Partial<Record<keyof AppSettings, unknown>>;
    return {
        program: isPath(program) ? program : DEFAULTS.program,
        playerModel: isModel(playerModel) ? playerModel : DEFAULTS.playerModel,
        commentatorModel: isModel(commentatorModel) ? commentatorModel : DEFAULTS.commentatorModel,
        commentary: typeof commentary === 'boolean' ? commentary : DEFAULTS.commentary,
        replayFolder: isPath(replayFolder) ? replayFolder : DEFAULTS.replayFolder,
        saveReplays: typeof saveReplays === 'boolean' ? saveReplays : DEFAULTS.saveReplays,
    };
}

export const appSettings: AppSettings = reactive({ ...DEFAULTS });

/** Reads the settings and saves every change from then on */
export async function keepSettings(store: SettingsStore): Promise<void> {
    const failed = (error: unknown) => console.warn('Snookr: the settings:', error);
    Object.assign(appSettings, validSettings(await store.read().catch(failed)));
    // one after another: the last change is the one that stays
    let saving: Promise<unknown> = Promise.resolve();
    watch(appSettings, settings => {
        const now = { ...settings };
        saving = saving.then(() => store.write(now)).catch(failed);
    });
}
