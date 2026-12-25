import { describe, expect, it } from 'vitest';
import { Physics } from '../physics/Physics';
import { ShotRecorder } from '../rules';
import type { TableBall } from '../physics/TableBall';
import { TableBoundary } from '../physics/TableBoundary';
import { TableBoundaryPoint } from '../physics/TableBoundaryPoint';
import { TablePot } from '../physics/TablePot';
import { TablePots } from '../physics/TablePots';
import { Vector } from '../math/Vector';
import { ball, ballSet } from '../physics/testing';

/** Square 100 x 100 table; the boundary elements are 0: y = 0, 1: x = 100, 2: y = 100, 3: x = 0 */
const BOUNDARY = new TableBoundary([
    new TableBoundaryPoint(0, 0, 0),
    new TableBoundaryPoint(100, 0, 0),
    new TableBoundaryPoint(100, 100, 0),
    new TableBoundaryPoint(0, 100, 0),
]);
const RIGHT_CUSHION = 1;

function play(balls: ReturnType<typeof ballSet>, pots: TablePot[] = []): ShotRecorder<TableBall> {
    const physics = new Physics(BOUNDARY, new TablePots(pots), {});
    const shotData = new ShotRecorder<TableBall>();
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
        const pots = [new TablePot(10, 10, 3), new TablePot(80, 50, 3)];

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
