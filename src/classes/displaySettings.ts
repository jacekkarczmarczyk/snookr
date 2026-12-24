import { reactive, watch } from 'vue';
import { THOUGHT_LOOKS } from '../drawing/thoughtPainter';
import type { ThoughtLook } from '../drawing/thoughtPainter';

/** How Claude shows the shots it thinks about; off: only the ghost ball at the cue */
export type Thinking = ThoughtLook | 'off';

export const THINKING: readonly Thinking[] = [...THOUGHT_LOOKS, 'off'];

/** What the players see on the table (SNKR-164). Remembered in localStorage. */
export interface DisplaySettings {
    thinking: Thinking;
    /** The plan of Claude is drawn on the table */
    plan: boolean;
}

export const DISPLAY_STORAGE_KEY = 'snookr.display';

const DEFAULTS: DisplaySettings = { thinking: 'ghosts', plan: true };

/**
 * The settings remembered, the defaults for what is missing or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadDisplaySettings(storage?: Pick<Storage, 'getItem'>): DisplaySettings {
    try {
        const saved = JSON.parse((storage ?? localStorage).getItem(DISPLAY_STORAGE_KEY) ?? '{}') as Partial<Record<keyof DisplaySettings, unknown>> | null;
        return {
            thinking: THINKING.find(each => each === saved?.thinking) ?? DEFAULTS.thinking,
            plan: typeof saved?.plan === 'boolean' ? saved.plan : DEFAULTS.plan,
        };
    } catch {
        return { ...DEFAULTS };
    }
}

export const displaySettings: DisplaySettings = reactive(loadDisplaySettings());

watch(displaySettings, value => {
    try {
        localStorage.setItem(DISPLAY_STORAGE_KEY, JSON.stringify(value));
    } catch {
        // storage not available - the settings are kept only for this page load
    }
});
