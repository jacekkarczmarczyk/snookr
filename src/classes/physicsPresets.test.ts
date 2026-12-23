import { afterEach, describe, expect, it } from 'vitest';
import { loadTuning, PHYSICS_PRESETS, placeTestShot, saveTuning, TEST_SHOTS, testShotPower, TUNING_KNOBS } from './physicsPresets';
import { DEFAULT_TUNING, getPhysicsTuning, ROLLING_DECELERATION, tunePhysics } from './snookrRealPhysics';

const POCKETS = [{ x: 0, y: 0 }, { x: 68, y: 0 }, { x: 0, y: 136 }, { x: 68, y: 136 }];

describe('the tuning of the physics', () => {
    afterEach(() => tunePhysics());

    it('changes the values the physics goes by, and back', () => {
        const before = ROLLING_DECELERATION;
        tunePhysics({ rollingResistance: 2 * DEFAULT_TUNING.rollingResistance });
        expect(ROLLING_DECELERATION).toBeCloseTo(2 * before, 12);
        tunePhysics();
        expect(ROLLING_DECELERATION).toBe(before);
        expect(getPhysicsTuning()).toEqual(DEFAULT_TUNING);
    });

    it('every value has a knob, the presets are within its range', () => {
        expect(TUNING_KNOBS.map(knob => knob.key).sort()).toEqual(Object.keys(DEFAULT_TUNING).sort());
        PHYSICS_PRESETS.forEach(({ tuning }) => TUNING_KNOBS.forEach(({ key, min, max }) => {
            expect(tuning[key]).toBeGreaterThanOrEqual(min);
            expect(tuning[key]).toBeLessThanOrEqual(max);
        }));
    });

    it('is kept, a wrong value is left out', () => {
        let kept = '';
        saveTuning({ setItem: (_, value) => kept = value }, { ...DEFAULT_TUNING, cushionFriction: 0.41, timeScale: 99 });
        const loaded = loadTuning({ getItem: () => kept });
        expect(loaded.cushionFriction).toBe(0.41);
        expect(loaded.timeScale).toBe(PHYSICS_PRESETS[0].tuning.timeScale);
        expect(loadTuning({ getItem: () => 'x' })).toEqual(PHYSICS_PRESETS[0].tuning);
    });

    it('the test shots are on the table, the object ball touched by the cue ball at the point aimed at', () => {
        TEST_SHOTS.forEach((shot) => {
            const { cueBall, object, aimAt } = placeTestShot(shot, POCKETS, 1);
            [cueBall, ...(object ? [object] : [])].forEach(({ x, y }) => {
                expect(x > 2 && x < 66 && y > 2 && y < 134, shot.id).toBe(true);
            });
            if (object) {
                expect(Math.hypot(object.x - aimAt.x, object.y - aimAt.y)).toBeCloseTo(2, 9);
            }
        });
        expect(testShotPower(DEFAULT_TUNING.maxShotSpeed / 2, 8.5)).toBeCloseTo(50, 9);
    });
});
