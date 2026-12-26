import type { BallPlace } from './gameRecord';
import type { StruckShot } from './Training';

/** The training under way, in localStorage: a refresh of the page does not lose it */
export const TRAINING_STORAGE_KEY = 'snookr.training';

/** The shots and the changes made by hand kept there, the last ones: every one is a few kB */
const MAX_STEPS = 100;

/** The training before a shot or a change made by hand: the table and what restore brought back */
export interface TrainingStep {
    places: BallPlace[];
    layout: BallPlace[];
    touched: boolean;
    canRestore: boolean;
    /** The shot; undefined: a change made by hand */
    shot?: StruckShot;
}

export interface SavedTraining {
    /** The game, the rules, the table: only the training on the same one goes on */
    table: string;
    /** The numbers of the balls in the order of the ball set: pool balls are racked in another one every time */
    numbers: (number | null)[];
    now: TrainingStep;
    steps: readonly TrainingStep[];
    undone: readonly TrainingStep[];
}

export function saveTraining(training: SavedTraining): void {
    try {
        localStorage.setItem(TRAINING_STORAGE_KEY, JSON.stringify({ ...training, steps: training.steps.slice(-MAX_STEPS), undone: training.undone.slice(-MAX_STEPS) }));
    } catch (error) {
        // no room or no storage: it is only not there after a refresh
        console.warn('Snookr: the training is not saved:', error);
    }
}

export function forgetTraining(): void {
    try {
        localStorage.removeItem(TRAINING_STORAGE_KEY);
    } catch {
        // there is no storage, nothing was saved
    }
}

/** The training saved on this table, null: none, or not a valid one */
export function loadTraining(table: string): SavedTraining | null {
    try {
        const saved = JSON.parse(localStorage.getItem(TRAINING_STORAGE_KEY) ?? 'null') as SavedTraining | null;
        if (saved?.table !== table || !saved.numbers.length) {
            return null;
        }
        const count = saved.numbers.length;
        return [saved.now, ...saved.steps, ...saved.undone].every(step => isStep(step, count)) ? saved : null;
    } catch {
        return null;
    }
}

function isStep({ places, layout, shot }: TrainingStep, count: number): boolean {
    return arePlaces(places, count) && arePlaces(layout, count)
        && (!shot || (arePlaces(shot.balls, count) && [shot.speed.x, shot.speed.y, shot.forward, shot.side].every(Number.isFinite)));
}

function arePlaces(places: readonly BallPlace[], count: number): boolean {
    return places.length === count && places.every(({ x, y, potted }) => Number.isFinite(x) && Number.isFinite(y) && typeof potted === 'boolean');
}
