import { describe, expect, it } from 'vitest';
import { addCueSample, getStrokePower, getStrokeSpeed, POWER_PER_PX_PER_MS } from './snookrCueStroke';
import type { CueSample } from './snookrCueStroke';

/** A push up the screen at the speed (px/ms) for the time (ms), the mouse sending its position at the rate (Hz) */
function push(speed: number, duration: number, hertz: number): CueSample[] {
    let samples: CueSample[] = [];
    for (let time = 0; time <= duration; time += 1000 / hertz) {
        samples = addCueSample(samples, { time, x: 100, y: 500 - speed * time });
    }
    return samples;
}

describe('cue stroke', () => {
    it('the same hand speed gives the same power with a 125 Hz and a 1000 Hz mouse', () => {
        expect(getStrokeSpeed(push(4, 120, 125))).toBeCloseTo(4);
        expect(getStrokeSpeed(push(4, 120, 1000))).toBeCloseTo(4);
        expect(getStrokePower(push(4, 120, 1000))).toBeCloseTo(4 * POWER_PER_PX_PER_MS);
    });

    it('one event coming late with a longer move does not make the shot much stronger', () => {
        // every 8 ms 32 px (4 px/ms), the last event after 16 ms with 64 px: the hand did not go faster
        const samples = push(4, 96, 125);
        const last = samples[samples.length - 1];
        const late = addCueSample(samples, { time: last.time + 16, x: 100, y: last.y - 64 });
        expect(getStrokeSpeed(late)).toBeCloseTo(4);
    });

    it('the end of the stroke counts: a push speeding up gives the speed of its last part', () => {
        let samples = push(1, 200, 125);
        const last = samples[samples.length - 1];
        for (let step = 1; step <= 5; step++) {
            samples = addCueSample(samples, { time: last.time + 8 * step, x: 100, y: last.y - 6 * 8 * step });
        }
        expect(getStrokeSpeed(samples)).toBeCloseTo(6);
    });

    it('the pulling back before a short push does not lower the power', () => {
        // pulled back 40 px in 80 ms, then two events of a push at 4 px/ms
        let samples = push(-0.5, 80, 125);
        const last = samples[samples.length - 1];
        samples = addCueSample(samples, { time: last.time + 8, x: 100, y: last.y - 32 });
        samples = addCueSample(samples, { time: last.time + 16, x: 100, y: last.y - 64 });
        expect(getStrokeSpeed(samples)).toBeCloseTo(4);
    });

    it('a cue pulled back or not moving gives no power', () => {
        expect(getStrokeSpeed(push(-2, 100, 125))).toBe(0);
        expect(getStrokeSpeed(push(0, 100, 125))).toBe(0);
        expect(getStrokeSpeed([{ time: 0, x: 0, y: 0 }])).toBe(0);
    });
});
