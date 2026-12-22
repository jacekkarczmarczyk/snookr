import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import { SnookrPhysics } from './SnookrPhysics';
import type { SnookrTableBoundary } from './SnookrTableBoundary';
import type { SnookrTablePots } from './SnookrTablePots';
import { DEFAULT_STEPS_PER_SECOND } from './snookrPhysicsClock';
import { METRES_PER_UNIT, ROLLING_RESISTANCE, speedToUnits, TIME_SCALE } from './snookrRealPhysics';
import { Vector } from './Vector';

const physics = new SnookrPhysics({} as SnookrTableBoundary, {} as SnookrTablePots, {});

/** How far (units) and how long (steps) a ball rolls from the speed (units per step) on an endless cloth */
function roll(speed: number): { distance: number; steps: number } {
    const ball = new SnookrBall(1, 'white', Point.create());
    ball.setSpeed(Vector.create(speed, 0));
    let distance = 0;
    let steps = 0;
    while (ball.getSpeed().getLength() > 0) {
        distance += ball.getSpeed().getLength();
        physics.slowDown(ball, 1);
        steps++;
    }
    return { distance, steps };
}

describe('rolling resistance', () => {
    it('twice the speed rolls four times as far (the same loss of speed at every speed)', () => {
        const slow = roll(0.5).distance;
        expect(roll(1).distance / slow).toBeCloseTo(4, 1);
        expect(roll(2).distance / slow).toBeCloseTo(16, 0);
    });

    it('the distance and the time of a real table: d = v² / (2 μ g), t = v / (μ g)', () => {
        // 0.84 m/s: about one length of a snooker table (3.569 m)
        const { distance, steps } = roll(speedToUnits(0.84));
        const metres = distance * METRES_PER_UNIT;
        const seconds = steps / DEFAULT_STEPS_PER_SECOND * TIME_SCALE;
        expect(metres).toBeCloseTo(0.84 ** 2 / (2 * ROLLING_RESISTANCE * 9.81), 1);
        expect(seconds).toBeCloseTo(0.84 / (ROLLING_RESISTANCE * 9.81), 0);
    });
});
