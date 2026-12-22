import type { BallSet } from '../BallSet';
import type { SnookerBallOn } from './ballOn';
import { colorValue, MIN_FOUL } from './points';

const MAX_COLOR_VALUE = colorValue('black');

/**
 * The most points the players can still score in the frame, with the ball on.
 */
export function getPointsRemaining(ballOn: SnookerBallOn, ballsLeft: BallSet): number {
    const reds = ballsLeft.only('red').count();
    const colors = ballsLeft.not('red').not('white').reduce((sum, ball) => sum + colorValue(ball), 0);
    // every red can be followed by the black
    const points = reds * (1 + MAX_COLOR_VALUE) + colors;

    switch (ballOn.kind) {
        case 'anyColor':
            // the colour after the potted red
            return points + MAX_COLOR_VALUE;
        case 'freeBall':
            // the nominated ball counts as one more ball on
            return points + (ballOn.color === 'red' ? 1 + MAX_COLOR_VALUE : colorValue(ballOn.color));
        default:
            return points;
    }
}

/**
 * Snookers the player needs to be able to draw level, 0 when the points left on the table are enough (a snooker
 * brings at least the lowest foul).
 */
export function getSnookersRequired(score: number, opponentScore: number, pointsRemaining: number): number {
    const missing = opponentScore - score - pointsRemaining;
    return missing > 0 ? Math.ceil(missing / MIN_FOUL) : 0;
}

/**
 * The value of the ball on and the points left after it is potted (the lowest when the player chooses the colour).
 */
function getBallOnPot(ballOn: SnookerBallOn, pointsRemaining: number): { value: number; pointsLeft: number } {
    switch (ballOn.kind) {
        case 'red':
            // the colour after the red is the player's chance only
            return { value: 1, pointsLeft: pointsRemaining - 1 - MAX_COLOR_VALUE };
        case 'anyColor':
            return { value: colorValue('yellow'), pointsLeft: pointsRemaining - MAX_COLOR_VALUE };
        case 'color':
        case 'freeBall':
            return ballOn.color === 'red'
                ? getBallOnPot({ kind: 'red' }, pointsRemaining)
                : { value: colorValue(ballOn.color), pointsLeft: pointsRemaining - colorValue(ballOn.color) };
    }
}

/**
 * Frame ball: after potting the ball on the opponent needs snookers (and does not need them yet).
 */
export function isFrameBall(ballOn: SnookerBallOn, score: number, opponentScore: number, pointsRemaining: number): boolean {
    if (getSnookersRequired(opponentScore, score, pointsRemaining) > 0) {
        return false;
    }
    const pot = getBallOnPot(ballOn, pointsRemaining);
    return getSnookersRequired(opponentScore, score + pot.value, pot.pointsLeft) > 0;
}
