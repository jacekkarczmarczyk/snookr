import { reactive, watch } from 'vue';
import { THOUGHT_LOOKS } from '../drawing/thoughtPainter';
import type { ThoughtLook } from '../drawing/thoughtPainter';

/** How the shot Claude thinks about, or a human aims, is shown; off: only the ghost ball at the cue */
export type Thinking = ThoughtLook | 'off';

export const THINKING: readonly Thinking[] = [...THOUGHT_LOOKS, 'off'];

/**
 * What is seen of Claude's turn while a commentator is heard (SNKR-158): its drawing in turns with the thinking and the
 * plan of Claude, only the drawing, or only the thinking and the plan
 */
export const COMMENTARY_VIEWS = ['both', 'commentator', 'thinking'] as const;
export type CommentaryView = typeof COMMENTARY_VIEWS[number];

/** What the players see on the table (SNKR-164) and how they play in every game. Remembered in localStorage. */
export interface DisplaySettings {
    thinking: Thinking;
    /** The plan of Claude is drawn on the table */
    plan: boolean;
    /** The shot a human aims (SNKR-170) */
    aiming: Thinking;
    /** It is shown only while the button of the mouse is held (the cue is drawn), else all the time */
    aimingHeld: boolean;
    commentary: CommentaryView;
    /** The last shot is played again in slow motion (SNKR-163) */
    slowReplay: boolean;
    /** Where a shot is to be declared (the ball and the pocket, a colour in snooker), it is not played before (SNKR-155) */
    mustCall: boolean;
}

export const DISPLAY_STORAGE_KEY = 'snookr.display';

/** How the shot aimed is shown */
export type AimSettings = Pick<DisplaySettings, 'aiming' | 'aimingHeld'>;

/** The training has its own (SNKR-231) */
export const TRAINING_DISPLAY_STORAGE_KEY = 'snookr.trainingDisplay';

const DEFAULTS: DisplaySettings = { thinking: 'ghosts', plan: true, aiming: 'off', aimingHeld: false, commentary: 'both', slowReplay: false, mustCall: false };

/**
 * The settings remembered, the defaults for what is missing or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadDisplaySettings(storage?: Pick<Storage, 'getItem'>, storageKey = DISPLAY_STORAGE_KEY): DisplaySettings {
    try {
        const saved = JSON.parse((storage ?? localStorage).getItem(storageKey) ?? '{}') as Partial<Record<keyof DisplaySettings, unknown>> | null;
        return {
            thinking: THINKING.find(each => each === saved?.thinking) ?? DEFAULTS.thinking,
            plan: typeof saved?.plan === 'boolean' ? saved.plan : DEFAULTS.plan,
            aiming: THINKING.find(each => each === saved?.aiming) ?? DEFAULTS.aiming,
            aimingHeld: typeof saved?.aimingHeld === 'boolean' ? saved.aimingHeld : DEFAULTS.aimingHeld,
            commentary: COMMENTARY_VIEWS.find(each => each === saved?.commentary) ?? DEFAULTS.commentary,
            slowReplay: typeof saved?.slowReplay === 'boolean' ? saved.slowReplay : DEFAULTS.slowReplay,
            mustCall: typeof saved?.mustCall === 'boolean' ? saved.mustCall : DEFAULTS.mustCall,
        };
    } catch {
        return { ...DEFAULTS };
    }
}

/**
 * The thinking and the plan of Claude give way to the commentator
 *
 * @param heard a commentator is connected and heard
 * @param drawing its drawing is on the table now
 */
export function thinkingHidden(view: CommentaryView, heard: boolean, drawing: boolean): boolean {
    return view === 'both' ? drawing : view === 'commentator' && (heard || drawing);
}

function loadTrainingDisplay(): AimSettings {
    const { aiming, aimingHeld } = loadDisplaySettings(undefined, TRAINING_DISPLAY_STORAGE_KEY);
    return { aiming, aimingHeld };
}

export const displaySettings: DisplaySettings = reactive(loadDisplaySettings());
export const trainingDisplay: AimSettings = reactive(loadTrainingDisplay());

function remember(settings: object, storageKey: string): void {
    watch(settings, value => {
        try {
            localStorage.setItem(storageKey, JSON.stringify(value));
        } catch {
            // storage not available - the settings are kept only for this page load
        }
    });
}

remember(displaySettings, DISPLAY_STORAGE_KEY);
remember(trainingDisplay, TRAINING_DISPLAY_STORAGE_KEY);
