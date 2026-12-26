/** localStorage key of the number of physics steps per second (Physics.recalculatePositions with the length 1) */
export const STEPS_PER_SECOND_STORAGE_KEY = 'snookr.physicsStepsPerSecond';

/** The default: the pace of the game on a 144 Hz monitor, where it was one step for every frame */
export const DEFAULT_STEPS_PER_SECOND = 144;

/** Most steps made up in one frame: after a long pause (a tab in the background) the game slows down instead */
export const MAX_STEPS_PER_FRAME = 10;

/**
 * The number of physics steps per second from localStorage, the default when not set or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadStepsPerSecond(storage?: Pick<Storage, 'getItem'>): number {
    try {
        const value = Number((storage ?? localStorage).getItem(STEPS_PER_SECOND_STORAGE_KEY) ?? NaN);
        return Number.isFinite(value) && value > 0 ? value : DEFAULT_STEPS_PER_SECOND;
    } catch {
        return DEFAULT_STEPS_PER_SECOND;
    }
}

/**
 * The physics steps due by the real time: the same number of steps every second whatever the refresh rate of the
 * monitor, so the balls go as fast on every monitor (the steps are always of the same length, so the paths do not
 * change either).
 */
export class PhysicsClock {
    private last = 0;
    private due = 0;

    constructor(private readonly stepsPerSecond: number) {
    }

    /**
     * @param now the time in milliseconds (performance.now())
     */
    start(now: number): void {
        this.last = now;
        this.due = 0;
    }

    /**
     * The whole steps due since the last call; the rest of a step is kept for the next one.
     *
     * @param pace below 1: slow motion since the last call
     */
    stepsDue(now: number, pace = 1): number {
        this.due += Math.max(0, now - this.last) * pace * this.stepsPerSecond / 1000;
        this.last = now;
        const steps = Math.min(MAX_STEPS_PER_FRAME, Math.floor(this.due));
        this.due = steps === MAX_STEPS_PER_FRAME ? 0 : this.due - steps;
        return steps;
    }

    /** How much of the next step is due already, 0 … 1 */
    getPart(): number {
        return this.due;
    }
}
