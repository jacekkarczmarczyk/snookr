import { describe, expect, it } from 'vitest';
import { DEFAULT_STEPS_PER_SECOND, loadStepsPerSecond, MAX_STEPS_PER_FRAME, PhysicsClock, STEPS_PER_SECOND_STORAGE_KEY } from './physicsClock';

/** Steps in one second of frames at the refresh rate */
function stepsInOneSecond(stepsPerSecond: number, hertz: number): number {
    const clock = new PhysicsClock(stepsPerSecond);
    clock.start(0);
    let steps = 0;
    for (let frame = 1; frame <= hertz; frame++) {
        steps += clock.stepsDue(frame * 1000 / hertz);
    }
    return steps;
}

describe('physics clock', () => {
    it('makes the same number of steps per second on every monitor', () => {
        [30, 60, 100, 144, 240].forEach((hertz) => {
            expect(stepsInOneSecond(144, hertz)).toBeGreaterThanOrEqual(143);
            expect(stepsInOneSecond(144, hertz)).toBeLessThanOrEqual(144);
            expect(stepsInOneSecond(60, hertz)).toBeGreaterThanOrEqual(59);
            expect(stepsInOneSecond(60, hertz)).toBeLessThanOrEqual(60);
        });
    });

    it('makes up at most MAX_STEPS_PER_FRAME steps after a long pause', () => {
        const clock = new PhysicsClock(144);
        clock.start(0);
        expect(clock.stepsDue(60000)).toBe(MAX_STEPS_PER_FRAME);
        // the pause is not made up later
        expect(clock.stepsDue(60000 + 1000 / 144)).toBe(1);
    });

    it('makes no step before the time of one', () => {
        const clock = new PhysicsClock(60);
        clock.start(1000);
        expect(clock.stepsDue(1000)).toBe(0);
        expect(clock.stepsDue(1010)).toBe(0);
        expect(clock.stepsDue(1017)).toBe(1);
    });

    it('in slow motion makes the steps as many times less often; the pace changed on the way counts from then on (SNKR-239)', () => {
        const clock = new PhysicsClock(100);
        clock.start(0);
        expect(clock.stepsDue(80, 1 / 16)).toBe(0);
        expect(clock.getPart()).toBeCloseTo(0.5);
        expect(clock.stepsDue(160, 1 / 16)).toBe(1);
        expect(clock.stepsDue(200, 1 / 2)).toBe(2);
        expect(clock.stepsDue(230)).toBe(3);
        expect(clock.getPart()).toBeCloseTo(0);
    });
});

describe('steps per second setting', () => {
    const storage = (value: string | null) => ({ getItem: (key: string) => key === STEPS_PER_SECOND_STORAGE_KEY ? value : null });

    it('is 144 unless set', () => {
        expect(loadStepsPerSecond(storage(null))).toBe(DEFAULT_STEPS_PER_SECOND);
        expect(DEFAULT_STEPS_PER_SECOND).toBe(144);
    });

    it('is read from the storage, a wrong value gives the default', () => {
        expect(loadStepsPerSecond(storage('60'))).toBe(60);
        expect(loadStepsPerSecond(storage('abc'))).toBe(DEFAULT_STEPS_PER_SECOND);
        expect(loadStepsPerSecond(storage('-5'))).toBe(DEFAULT_STEPS_PER_SECOND);
        expect(loadStepsPerSecond(storage(''))).toBe(DEFAULT_STEPS_PER_SECOND);
    });
});
