import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import type { BallType } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';

/** Ball radius in the tests */
export const R = 1;

/**
 * Helpers for the unit tests of the game: balls in table units.
 */
export function ball(type: BallType, x = 0, y = 0): SnookrBall {
    return SnookrBall.create(R, type, Point.create(x, y));
}

export function ballSet(...balls: SnookrBall[]): SnookrBallSet {
    return new SnookrBallSet(balls);
}
