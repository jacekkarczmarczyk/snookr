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

/** How many times slower the shots are played again (SNKR-239); 1: as they were played */
export const REPLAY_SLOWDOWNS = [1, 2, 4, 8, 12, 16] as const;
export type ReplaySlowdown = typeof REPLAY_SLOWDOWNS[number];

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
    /** Of the last shot (SNKR-163) and of the shots of a training */
    replaySlowdown: ReplaySlowdown;
    /** Where a shot is to be declared (the ball and the pocket, a colour in snooker), it is not played before (SNKR-155) */
    mustCall: boolean;
}

export const DISPLAY_STORAGE_KEY = 'snookr.display';

/** How the shot aimed is shown */
export type AimSettings = Pick<DisplaySettings, 'aiming' | 'aimingHeld'>;

/** What is seen in the training: not as in the matches (SNKR-231) */
export type TrainingDisplay = AimSettings & Pick<DisplaySettings, 'thinking'>;

export const TRAINING_DISPLAY_STORAGE_KEY = 'snookr.trainingDisplay';

const DEFAULTS: DisplaySettings = { thinking: 'ghosts', plan: true, aiming: 'off', aimingHeld: false, commentary: 'both', replaySlowdown: 1, mustCall: false };
const TRAINING_DEFAULTS: DisplaySettings = { ...DEFAULTS, thinking: 'lines' };

/**
 * The settings remembered, the defaults for what is missing or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadDisplaySettings(storage?: Pick<Storage, 'getItem'>, storageKey = DISPLAY_STORAGE_KEY, defaults = DEFAULTS): DisplaySettings {
    try {
        const saved = JSON.parse((storage ?? localStorage).getItem(storageKey) ?? '{}') as Partial<Record<keyof DisplaySettings, unknown>> | null;
        return {
            thinking: THINKING.find(each => each === saved?.thinking) ?? defaults.thinking,
            plan: typeof saved?.plan === 'boolean' ? saved.plan : defaults.plan,
            aiming: THINKING.find(each => each === saved?.aiming) ?? defaults.aiming,
            aimingHeld: typeof saved?.aimingHeld === 'boolean' ? saved.aimingHeld : defaults.aimingHeld,
            commentary: COMMENTARY_VIEWS.find(each => each === saved?.commentary) ?? defaults.commentary,
            replaySlowdown: REPLAY_SLOWDOWNS.find(each => each === saved?.replaySlowdown) ?? defaults.replaySlowdown,
            mustCall: typeof saved?.mustCall === 'boolean' ? saved.mustCall : defaults.mustCall,
        };
    } catch {
        return { ...defaults };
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

function loadTrainingDisplay(): TrainingDisplay {
    const { thinking, aiming, aimingHeld } = loadDisplaySettings(undefined, TRAINING_DISPLAY_STORAGE_KEY, TRAINING_DEFAULTS);
    return { thinking, aiming, aimingHeld };
}

export const displaySettings: DisplaySettings = reactive(loadDisplaySettings());
export const trainingDisplay: TrainingDisplay = reactive(loadTrainingDisplay());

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
