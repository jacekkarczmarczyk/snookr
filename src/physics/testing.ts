import { Point } from '../math/Point';
import { TableBall } from './TableBall';
import type { BallType } from './TableBall';
import { TableBallSet } from './TableBallSet';

/** Ball radius in the tests */
export const R = 1;

/**
 * Helpers for the unit tests of the game: balls in table units.
 */
export function ball(type: BallType, x = 0, y = 0): TableBall {
    return TableBall.create(R, type, Point.create(x, y));
}

export function ballSet(...balls: TableBall[]): TableBallSet {
    return new TableBallSet(balls);
}
