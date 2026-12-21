import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import type { BallType } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrShotData } from './SnookrShotData';
import { SnookrTimeFrameData } from './SnookrTimeFrameData';

/** Ball radius in the tests */
export const R = 1;

/**
 * Helpers for the unit tests: balls in table units and shots described by their outcome.
 */
export function ball(type: BallType, x = 0, y = 0): SnookrBall {
    return SnookrBall.create(R, type, Point.create(x, y));
}

export function ballSet(...balls: SnookrBall[]): SnookrBallSet {
    return new SnookrBallSet(balls);
}

export interface ShotOutcome {
    firstTouched?: SnookrBall | null;
    potted?: SnookrBall[];
    touching?: SnookrBall[];
    pushed?: SnookrBall | null;
}

/**
 * Data of a played shot; potted balls are marked as potted.
 */
export function shot({ firstTouched = null, potted = [], touching = [], pushed = null }: ShotOutcome = {}): SnookrShotData {
    const shotData = new SnookrShotData(touching, pushed);
    potted.forEach(pottedBall => pottedBall.setPotted());
    shotData.update(new SnookrTimeFrameData(firstTouched, new SnookrBallSet(potted), 0));
    return shotData;
}
