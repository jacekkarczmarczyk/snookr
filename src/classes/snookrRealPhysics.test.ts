import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrPhysics } from './SnookrPhysics';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePots } from './SnookrTablePots';
import { DEFAULT_STEPS_PER_SECOND } from './snookrPhysicsClock';
import { BALL_RESTITUTION, MAX_TIP_OFFSET, METRES_PER_UNIT, ROLLING_DECELERATION, ROLLING_RESISTANCE, slipAfterCollision, slipAfterShot, speedToUnits, TIME_SCALE } from './snookrRealPhysics';
import { R, ball, ballSet } from './testing';
import { Vector } from './Vector';

/** An endless cloth: no cushions, no pots */
const physics = new SnookrPhysics(new SnookrTableBoundary(), new SnookrTablePots(), {});

/** How far (units) and how long (steps) a ball rolls from the speed (units per step) on an endless cloth */
function roll(speed: number): { distance: number; steps: number } {
    const ball = new SnookrBall(1, 'white', Point.create());
    ball.setSpeed(Vector.create(speed, 0));
    const balls = new SnookrBallSet([ball]);
    let steps = 0;
    while (ball.getSpeed().getLength() > 0) {
        physics.recalculatePositions(balls, 1);
        steps++;
    }
    return { distance: ball.getPosition().getX(), steps };
}

/** A table 1000 x 1000 without pockets: the balls do not reach the cushions in the tests */
const WIDE = new SnookrTableBoundary([
    new SnookrTableBoundaryPoint(0, 0, 0),
    new SnookrTableBoundaryPoint(1000, 0, 0),
    new SnookrTableBoundaryPoint(1000, 1000, 0),
    new SnookrTableBoundaryPoint(0, 1000, 0),
]);

/**
 * The cue ball played along x with the speed (m/s) and the tip offset into an object ball in front of it (the gap
 * between the balls, in radii); where the cue ball stops, relative to the place of the hit (positive: it followed,
 * negative: it came back). Real speeds: the paths do not depend on TIME_SCALE.
 */
function playFullHit(metresPerSecond: number, tipOffset: number, gap: number): number {
    const tablePhysics = new SnookrPhysics(WIDE, new SnookrTablePots([]), {});
    const white = ball('white', 100, 500);
    const red = ball('red', 100 + 2 * R + gap, 500);
    white.setSpeed(Vector.create(speedToUnits(metresPerSecond), 0));
    white.setForwardSpin(slipAfterShot(white.getSpeed(), tipOffset));
    const balls = ballSet(white, red);
    for (let step = 0; step < 100000 && !balls.allStopped(); step++) {
        tablePhysics.recalculatePositions(balls, 1);
    }
    return white.getPosition().getX() - (100 + gap);
}

/** The slip of a ball sent along x with the speed 1 and the tip offset (the number along x) */
function slipOf(tipOffset: number): number {
    return slipAfterShot(Vector.create(1, 0), tipOffset).getX();
}

/** A full hit: the speed of the cue ball (1 before) right after it, along x */
const AFTER_FULL_HIT = (1 - BALL_RESTITUTION) / 2;

describe('sliding and rolling', () => {
    it('a ball hit in the centre slides and then rolls with 5/7 of its speed', () => {
        const ballHit = new SnookrBall(1, 'white', Point.create());
        ballHit.setSpeed(Vector.create(1, 0));
        ballHit.setForwardSpin(slipAfterShot(ballHit.getSpeed(), 0));
        const balls = new SnookrBallSet([ballHit]);
        let steps = 0;
        while (ballHit.getForwardSpin().getLength() > 0) {
            physics.recalculatePositions(balls, 1);
            steps++;
        }
        expect(ballHit.getSpeed().getX() + steps * ROLLING_DECELERATION).toBeCloseTo(5 / 7, 6);
    });

    it('a full hit while the cue ball slides without spin: it stops (stun)', () => {
        const slip = slipAfterCollision(slipOf(0), 1, AFTER_FULL_HIT);
        expect(Math.abs(AFTER_FULL_HIT + slip)).toBeLessThan(0.02);
    });

    it('a full hit of a rolling cue ball: it follows the object ball with about 2/7 of the speed', () => {
        const slip = slipAfterCollision(0, 1, AFTER_FULL_HIT);
        expect(AFTER_FULL_HIT + slip).toBeCloseTo(AFTER_FULL_HIT + 2 / 7 * (1 - AFTER_FULL_HIT), 6);
    });

    it('a full hit with the bottom spin: the cue ball comes back', () => {
        const slip = slipAfterCollision(slipOf(-MAX_TIP_OFFSET), 1, AFTER_FULL_HIT);
        expect(AFTER_FULL_HIT + slip).toBeLessThan(-0.3);
    });

    it('the follow and the draw grow with the power and shrink with the distance to the object ball', () => {
        // 1.9 m/s: a firm shot, 0.95 m/s: a soft one
        expect(playFullHit(1.9, MAX_TIP_OFFSET, 3)).toBeGreaterThan(playFullHit(0.95, MAX_TIP_OFFSET, 3));
        expect(playFullHit(1.9, -MAX_TIP_OFFSET, 3)).toBeLessThan(playFullHit(0.95, -MAX_TIP_OFFSET, 3));
        expect(playFullHit(1.9, -MAX_TIP_OFFSET, 3)).toBeLessThan(0);
        // farther the cloth takes more of the bottom spin before the hit (at about 15 radii the ball already rolls)
        expect(playFullHit(1.9, -MAX_TIP_OFFSET, 3)).toBeLessThan(playFullHit(1.9, -MAX_TIP_OFFSET, 8));
        expect(playFullHit(1.9, -MAX_TIP_OFFSET, 8)).toBeLessThan(0);
        expect(playFullHit(1.9, -MAX_TIP_OFFSET, 30)).toBeGreaterThan(0);
        expect(Math.abs(playFullHit(1.9, 0, 0.5))).toBeLessThan(2);
    });
});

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
