import { describe, expect, it } from 'vitest';
import { SnookrPhysics } from './SnookrPhysics';
import { ShotRecorder } from '../rules';
import type { SnookrBall } from './SnookrBall';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePot } from './SnookrTablePot';
import { SnookrTablePots } from './SnookrTablePots';
import { MAX_TIP_OFFSET, slipAfterShot } from './snookrRealPhysics';
import { Vector } from './Vector';
import { ball, ballSet } from './testing';

/** Square 100 x 100 table; the boundary elements are 0: y = 0, 1: x = 100, 2: y = 100, 3: x = 0 */
const BOUNDARY = new SnookrTableBoundary([
    new SnookrTableBoundaryPoint(0, 0, 0),
    new SnookrTableBoundaryPoint(100, 0, 0),
    new SnookrTableBoundaryPoint(100, 100, 0),
    new SnookrTableBoundaryPoint(0, 100, 0),
]);
const RIGHT_CUSHION = 1;

function play(balls: ReturnType<typeof ballSet>, pots: SnookrTablePot[] = []): ShotRecorder<SnookrBall> {
    const physics = new SnookrPhysics(BOUNDARY, new SnookrTablePots(pots), {});
    const shotData = new ShotRecorder<SnookrBall>();
    shotData.getLog().track(balls.unpotted());
    for (let frame = 0; frame < 5000 && !balls.unpotted().allStopped(); frame++) {
        shotData.update(physics.recalculatePositions(balls, 1), balls.unpotted());
    }
    return shotData;
}

describe('shot log from the physics', () => {
    it('records the contact, then the object ball to the cushion, in order', () => {
        const white = ball('white', 20, 50);
        const red = ball('red', 40, 50);
        white.setSpeed(Vector.create(2, 0));

        const log = play(ballSet(white, red)).getLog();
        const [first, second] = log.getEvents();

        expect(first).toMatchObject({ type: 'balls' });
        expect(log.getFirstContact()?.ball).toBe(red);
        expect(second).toMatchObject({ type: 'cushion', ball: red, element: RIGHT_CUSHION });
        expect(log.isRailAfterContact()).toBe(true);
        expect(log.getObjectBallsToCushion()).toEqual([red]);
    });

    it('records the pocket of a potted ball', () => {
        const white = ball('white', 20, 50);
        const red = ball('red', 40, 50);
        white.setSpeed(Vector.create(2, 0));
        // with the bottom spin: a rolling cue ball would follow the red into the pocket
        white.setForwardSpin(slipAfterShot(white.getSpeed(), -MAX_TIP_OFFSET));
        const pots = [new SnookrTablePot(10, 10, 3), new SnookrTablePot(80, 50, 3)];

        const shotData = play(ballSet(white, red), pots);

        expect(shotData.getLog().getPotted()).toEqual([red]);
        expect(shotData.getLog().getPocketOf(red)).toBe(1);
        expect(shotData.getLog().getPocketOf(white)).toBeNull();
        expect(shotData.getBallsPotted()).toHaveLength(1);
    });

    it('tracks how far every ball got', () => {
        const white = ball('white', 20, 50);
        const red = ball('red', 40, 50);
        white.setSpeed(Vector.create(2, 0));

        const log = play(ballSet(white, red)).getLog();

        // the start positions count, the balls stay on the line y = 50
        expect(log.getReach(white)).toMatchObject({ minY: 50, maxY: 50 });
        expect(log.getReach(white)!.minX).toBeLessThanOrEqual(20);
        expect(log.getReach(white)!.maxX).toBeGreaterThanOrEqual(20);
        // the red reached the right cushion
        expect(log.getReach(red)!.maxX).toBeGreaterThan(98);
        expect(log.getReach(red)!.minX).toBeLessThanOrEqual(40);
    });
});
