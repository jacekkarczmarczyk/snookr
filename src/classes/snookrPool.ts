import type { Point } from './Point';
import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import type { CueBallZone } from './SnookrRuleset';

/**
 * Pool rules see the balls by their numbers: 0 is the cue ball, 1-15 the object balls (in English pool 1-7 are
 * the reds and 9-15 the yellows). The game gives the mapping, so the rules do not care how the balls look.
 */
export type BallNumberOf = (ball: SnookrBall) => number;

/**
 * What the pool rules need to know about the table.
 */
export interface PoolTableInfo {
    /** Distance of the point from the head cushion (the end the players break from), along the table */
    along(point: Point): number;
    /** Length of the playing surface */
    length: number;
}

export interface PoolEnvironment {
    numberOf: BallNumberOf;
    table: PoolTableInfo;
}

/** The two groups of 8-ball: 1-7 (solids, reds) and 9-15 (stripes, yellows) */
export type PoolGroup = 'low' | 'high';

export function groupOf(ballNumber: number): PoolGroup | null {
    if (ballNumber >= 1 && ballNumber <= 7) {
        return 'low';
    }
    if (ballNumber >= 9 && ballNumber <= 15) {
        return 'high';
    }
    return null;
}

export function otherGroup(group: PoolGroup): PoolGroup {
    return group === 'low' ? 'high' : 'low';
}

/**
 * Numbers of the object balls of the set (without the cue ball).
 */
export function objectNumbers(balls: SnookrBallSet, numberOf: BallNumberOf): number[] {
    return balls.map(numberOf).filter(ballNumber => ballNumber !== 0);
}

const ZONE_LABELS: Record<CueBallZone, string> = {
    D: 'bila w ręku w D',
    anywhere: 'bila w ręku',
    kitchen: 'bila w ręku za linią główną',
    baulk: 'bila w ręku w baulk',
};

export function describeInHand(zone: CueBallZone): string {
    return ZONE_LABELS[zone];
}
