import { describe, expect, it } from 'vitest';
import { LineArc } from './LineArc';
import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrPhysics } from './SnookrPhysics';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePots } from './SnookrTablePots';
import { Vector } from './Vector';
import { R, ball, ballSet } from './testing';

/**
 * Table 100 x 100 with a pocket mouth in the left cushion (x = 0) between y = 40 and y = 60, 10 deep; the corners of
 * the mouth are rounded like the jaws of a pocket (d = 3).
 */
const BOUNDARY = new SnookrTableBoundary([
    new SnookrTableBoundaryPoint(0, 0, 0),
    new SnookrTableBoundaryPoint(100, 0, 0),
    new SnookrTableBoundaryPoint(100, 100, 0),
    new SnookrTableBoundaryPoint(0, 100, 0),
    new SnookrTableBoundaryPoint(0, 60, 3),
    new SnookrTableBoundaryPoint(-10, 60, 0),
    new SnookrTableBoundaryPoint(-10, 40, 0),
    new SnookrTableBoundaryPoint(0, 40, 3),
]);

/** The jaw at (0, 60) */
const JAW = BOUNDARY.getBoundaryElements().find((element): element is LineArc => element instanceof LineArc && element.getCenter().getY() > 50)!;

/** Physics that stops an endless loop of events within one frame (as it was with a collision at the time 0) */
class GuardedPhysics extends SnookrPhysics {
    private events = 0;

    override getFirstEvent(ballSet: SnookrBallSet, frameLength: number) {
        if (++this.events > 10000) {
            throw new Error('Endless loop of events');
        }
        return super.getFirstEvent(ballSet, frameLength);
    }

    override recalculatePositions(ballSet: SnookrBallSet, frameLength: number) {
        this.events = 0;
        return super.recalculatePositions(ballSet, frameLength);
    }
}

/**
 * Plays the frames (enough to reach the cushion and leave it, too few to reach another one: with the rolling
 * resistance of a real table the ball rolls far); the number of its cushion hits
 */
function play(played: SnookrBall, frames = 30): number {
    const physics = new GuardedPhysics(BOUNDARY, new SnookrTablePots([]), {});
    const balls = ballSet(played);
    let cushions = 0;
    for (let frame = 0; frame < frames && !balls.allStopped(); frame++) {
        cushions += physics.recalculatePositions(balls, 1).getEvents().filter(event => event.type === 'cushion').length;
    }
    return cushions;
}

describe('cushions', () => {
    it('a ball bounces off a straight cushion', () => {
        const white = ball('white', 20.537, 20);
        white.setSpeed(Vector.create(-0.4713, 0.2131));

        expect(play(white, 100)).toBe(1);
        expect(white.getPosition().getX()).toBeGreaterThanOrEqual(R);
    });

    it('a ball overlapping a cushion and played into it comes back onto the table', () => {
        const white = ball('white', R - 1e-3, 20);
        white.setSpeed(Vector.create(-0.4713, 0.2131));

        expect(play(white)).toBe(1);
        expect(white.getPosition().getX()).toBeGreaterThan(R);
    });

    it('a ball overlapping a cushion and played onto the table goes free', () => {
        const white = ball('white', R - 1e-3, 20);
        white.setSpeed(Vector.create(0.4713, 0.2131));

        expect(play(white)).toBe(0);
        expect(white.getPosition().getX()).toBeGreaterThan(R);
    });

    it('a ball past the cushion line comes back onto the table', () => {
        const white = ball('white', -0.3, 20);
        white.setSpeed(Vector.create(0.8131, 0.0123));

        expect(play(white)).toBe(0);
        expect(white.getPosition().getX()).toBeGreaterThan(R);
    });

    it('a ball exactly at its radius from the cushion bounces once (no endless loop)', () => {
        const white = ball('white', R, 20);
        white.setSpeed(Vector.create(-0.5, 0.2));

        expect(play(white)).toBe(1);
        expect(white.getPosition().getX()).toBeGreaterThan(R);
    });

    it('a ball bounces off the jaw of a pocket', () => {
        const away = Vector.create(1, -1).normalize(JAW.getRadius() + R + 5);
        const white = ball('white', JAW.getCenter().getX() + away.getX(), JAW.getCenter().getY() + away.getY());
        white.setSpeed(away.clone().scale(-0.5 / away.getLength()));

        expect(play(white)).toBe(1);
        expect(white.getPosition().getDistance(JAW.getCenter())).toBeGreaterThan(JAW.getRadius() + R);
    });

    it('a ball overlapping the jaw of a pocket and played into it bounces off', () => {
        const away = Vector.create(1, -1).normalize(JAW.getRadius() + R - 1e-4);
        const white = ball('white', JAW.getCenter().getX() + away.getX(), JAW.getCenter().getY() + away.getY());
        white.setSpeed(away.clone().scale(-0.5 / away.getLength()));

        expect(play(white)).toBe(1);
        expect(white.getPosition().getDistance(JAW.getCenter())).toBeGreaterThan(JAW.getRadius() + R);
    });
});
