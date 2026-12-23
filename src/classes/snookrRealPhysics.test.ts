import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrPhysics } from './SnookrPhysics';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import { SnookrTablePots } from './SnookrTablePots';
import { DEFAULT_STEPS_PER_SECOND } from './snookrPhysicsClock';
import { DEFAULT_TUNING, METRES_PER_UNIT, speedToUnits } from './snookrRealPhysics';
import { Vector } from './Vector';

/** An endless cloth: no cushions, no pots */
const physics = new SnookrPhysics(new SnookrTableBoundary(), new SnookrTablePots(), {});

/** How far (units) and how long (steps) a ball rolls from the speed (units per step) on an endless cloth */
function roll(speed: number): { distance: number; steps: number } {
    const ball = new SnookrBall(1, 'white', Point.create());
    ball.setSpeed(Vector.create(speed, 0)).setRollSpeed(Vector.create(speed, 0));
    const balls = new SnookrBallSet([ball]);
    let steps = 0;
    while (ball.getSpeed().getLength() > 0) {
        physics.recalculatePositions(balls, 1);
        steps++;
    }
    return { distance: ball.getPosition().getX(), steps };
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
        const seconds = steps / DEFAULT_STEPS_PER_SECOND * DEFAULT_TUNING.timeScale;
        expect(metres).toBeCloseTo(0.84 ** 2 / (2 * DEFAULT_TUNING.rollingResistance * 9.81), 1);
        expect(seconds).toBeCloseTo(0.84 / (DEFAULT_TUNING.rollingResistance * 9.81), 0);
    });
});
