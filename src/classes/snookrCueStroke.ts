/** A position of the mouse while the cue is pushed: the time of the event (ms) and the screen position (px) */
export interface CueSample {
    time: number;
    x: number;
    y: number;
}

/** The hand speed is measured over the last part of the stroke of this length (ms) */
export const STROKE_WINDOW_MS = 40;

/**
 * The power of the shot (table units per physics step) for the hand speed of 1 px/ms: the power the user had with
 * the old power from one mouse event (a 125 Hz mouse, events every 7.5 ms, a table of 10.7 px per table unit).
 */
export const POWER_PER_PX_PER_MS = 0.7;

/** Samples older than this (ms) are not kept */
const KEPT_MS = 200;

/**
 * The samples with the new one, without those too old to matter.
 */
export function addCueSample(samples: CueSample[], sample: CueSample): CueSample[] {
    return [...samples.filter(each => each.time >= sample.time - KEPT_MS), sample];
}

/**
 * The speed of the hand pushing the cue forward (up the screen) at the end of the stroke, in px/ms: the distance over
 * the time of the last STROKE_WINDOW_MS of the forward push (the pulling back before it does not count), so it does
 * not depend on how often the mouse sends its position nor on one event coming late with a longer move.
 */
export function getStrokeSpeed(samples: CueSample[]): number {
    const first = strokeStart(samples);
    if (first === null) {
        return 0;
    }
    const last = samples[samples.length - 1];
    const time = last.time - samples[first].time;
    return time > 0 ? Math.max(0, (samples[first].y - last.y) / time) : 0;
}

/**
 * How crooked the end of the stroke is (SNKR-36): the move of the mouse to the right (+) or left (−) per the move
 * forward, over the same part of the stroke as the speed; 0: straight up the screen (or no move forward).
 */
export function getStrokeDeviation(samples: CueSample[]): number {
    const first = strokeStart(samples);
    if (first === null) {
        return 0;
    }
    const last = samples[samples.length - 1];
    const forward = samples[first].y - last.y;
    return forward > 0 ? (last.x - samples[first].x) / forward : 0;
}

/** The first sample of the end of the stroke (the last STROKE_WINDOW_MS of the forward push); null: too few */
function strokeStart(samples: CueSample[]): number | null {
    if (samples.length < 2) {
        return null;
    }
    const last = samples[samples.length - 1];
    // back from the end while the cue went forward and the sample is in the window: the turning point stays in
    let first = samples.length - 1;
    while (first > 0 && samples[first - 1].time >= last.time - STROKE_WINDOW_MS && samples[first - 1].y >= samples[first].y) {
        first--;
    }
    // no other sample in the window (one event late): the move from the one before
    return first === samples.length - 1 ? first - 1 : first;
}

/**
 * The power of the shot from the hand speed, the same on every screen size and mouse.
 */
export function getStrokePower(samples: CueSample[]): number {
    return getStrokeSpeed(samples) * POWER_PER_PX_PER_MS;
}
