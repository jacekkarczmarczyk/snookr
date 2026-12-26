import { reactive, watch } from 'vue';

/** The settings of the desktop app (SNKR-183): how it runs Claude, where the replays go, the updates. Kept in a file by the app. */
export interface AppSettings {
    /** Where Claude Code is; null: the app finds it by itself */
    program: string | null;
    /** The model of each player and of the commentator, as Claude Code knows them (an alias or a full name) */
    player1Model: string;
    player2Model: string;
    commentatorModel: string;
    /** Of the training (SNKR-237) */
    trainingModel: string;
    /** The commentator is quiet when nothing happens (SNKR-125) */
    saveTokens: boolean;
    /** Where the replays are (SNKR-184); null: the folder of the game in the documents */
    replayFolder: string | null;
    /** Every match is saved by itself */
    saveReplays: boolean;
    /** The updates (SNKR-186): looked for once a day */
    updateCheck: boolean;
    /** When it was looked for the last time (ms), and whether there was a newer version */
    updateChecked: number;
    updateWaits: boolean;
    /** The version the player does not want to hear of */
    updateHidden: string | null;
}

/** Where the settings are kept */
export interface SettingsStore {
    read(): Promise<unknown>;
    write(settings: AppSettings): Promise<unknown>;
}

const DEFAULTS: AppSettings = {
    program: null, player1Model: 'sonnet', player2Model: 'sonnet', commentatorModel: 'sonnet', trainingModel: 'sonnet', saveTokens: true,
    replayFolder: null, saveReplays: false,
    updateCheck: true, updateChecked: 0, updateWaits: false, updateHidden: null,
};

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const flag = (value: unknown, otherwise: boolean): boolean => typeof value === 'boolean' ? value : otherwise;
const model = (value: unknown, otherwise: string): string => typeof value === 'string' && /^[\w.[\]-]+$/.test(value) ? value : otherwise;

/** The settings saved, the defaults for what is missing or not valid */
export function validSettings(saved: unknown): AppSettings {
    // playerModel: one for both players, before SNKR-193
    const { program, playerModel, player1Model, player2Model, commentatorModel, trainingModel, saveTokens, replayFolder, saveReplays, updateCheck, updateChecked, updateWaits, updateHidden } = (saved ?? {}) as Partial<Record<keyof AppSettings | 'playerModel', unknown>>;
    const both = model(playerModel, DEFAULTS.player1Model);
    return {
        program: isText(program) ? program : DEFAULTS.program,
        player1Model: model(player1Model, both),
        player2Model: model(player2Model, both),
        commentatorModel: model(commentatorModel, DEFAULTS.commentatorModel),
        trainingModel: model(trainingModel, DEFAULTS.trainingModel),
        saveTokens: flag(saveTokens, DEFAULTS.saveTokens),
        replayFolder: isText(replayFolder) ? replayFolder : DEFAULTS.replayFolder,
        saveReplays: flag(saveReplays, DEFAULTS.saveReplays),
        updateCheck: flag(updateCheck, DEFAULTS.updateCheck),
        updateChecked: typeof updateChecked === 'number' ? updateChecked : DEFAULTS.updateChecked,
        updateWaits: flag(updateWaits, DEFAULTS.updateWaits),
        updateHidden: isText(updateHidden) ? updateHidden : DEFAULTS.updateHidden,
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
