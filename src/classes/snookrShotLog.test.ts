import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import { SnookrPhysics } from './SnookrPhysics';
import { SnookrShotData } from './SnookrShotData';
import { SnookrShotLog } from './SnookrShotLog';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePot } from './SnookrTablePot';
import { SnookrTablePots } from './SnookrTablePots';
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

function play(balls: ReturnType<typeof ballSet>, pots: SnookrTablePot[] = []): SnookrShotData {
    const physics = new SnookrPhysics(BOUNDARY, new SnookrTablePots(pots), {});
    const shotData = new SnookrShotData();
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
        const pots = [new SnookrTablePot(10, 10, 3), new SnookrTablePot(80, 50, 3)];

        const shotData = play(ballSet(white, red), pots);

        expect(shotData.getLog().getPotted()).toEqual([red]);
        expect(shotData.getLog().getPocketOf(red)).toBe(1);
        expect(shotData.getLog().getPocketOf(white)).toBeNull();
        expect(shotData.getBallsPotted().count()).toBe(1);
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

describe('shot log queries', () => {
    const at = Point.create();

    // WPA Rules of Play 3.3 No Rail After Contact: after the contact some ball must be driven to a rail
    it('a rail before the contact does not count as a rail after contact', () => {
        const white = ball('white');
        const red = ball('red');
        const log = new SnookrShotLog();
        log.add([
            { type: 'cushion', ball: white, element: 0, position: at },
            { type: 'balls', ball1: red, ball2: white, position1: at, position2: at },
        ]);

        expect(log.getFirstContact()?.ball).toBe(red);
        expect(log.isRailAfterContact()).toBe(false);
        expect(log.getCushionsAfterContact()).toEqual([]);
    });

    // WPA Rules of Play 3.3: the cue ball reaching a rail after the contact counts too
    it('the cue ball to a rail after the contact is a rail after contact', () => {
        const white = ball('white');
        const red = ball('red');
        const log = new SnookrShotLog();
        log.add([
            { type: 'balls', ball1: white, ball2: red, position1: at, position2: at },
            { type: 'cushion', ball: white, element: 2, position: at },
        ]);

        expect(log.isRailAfterContact()).toBe(true);
    });

    // WPA Rules of Play 4.3(d), 5.3: the number of object balls driven to a rail on the break, each ball once
    it('counts every object ball to a cushion once, without the cue ball', () => {
        const white = ball('white');
        const one = ball('red');
        const two = ball('yellow');
        const log = new SnookrShotLog();
        log.add([
            { type: 'balls', ball1: white, ball2: one, position1: at, position2: at },
            { type: 'cushion', ball: one, element: 0, position: at },
            { type: 'cushion', ball: white, element: 1, position: at },
            { type: 'cushion', ball: one, element: 3, position: at },
            { type: 'cushion', ball: two, element: 1, position: at },
        ]);

        expect(log.getObjectBallsToCushion()).toEqual([one, two]);
        expect(log.getCushionsOf(one)).toEqual([0, 3]);
    });

    // WPA Rules of Play 13.5: a valid bank - the called ball must not touch another ball
    it('lists the balls a ball touched', () => {
        const white = ball('white');
        const one = ball('red');
        const two = ball('yellow');
        const log = new SnookrShotLog();
        log.add([
            { type: 'balls', ball1: white, ball2: one, position1: at, position2: at },
            { type: 'balls', ball1: two, ball2: one, position1: at, position2: at },
        ]);

        expect(log.getContactsOf(one)).toEqual([white, two]);
        expect(log.getContactsOf(white)).toEqual([one]);
    });

    it('no contact: no first contact and no rail after contact', () => {
        const log = new SnookrShotLog();
        log.add([{ type: 'cushion', ball: ball('white'), element: 0, position: at }]);

        expect(log.getFirstContact()).toBeNull();
        expect(log.isRailAfterContact()).toBe(false);
    });
});
