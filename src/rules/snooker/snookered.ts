import type { BallColor } from '../ball';
import type { BallSet } from '../BallSet';
import { isPartiallyHiddenBehind } from '../geometry';
import type { Shot } from '../Shot';
import { getNominated, isBallOn } from './ballOn';
import type { SnookerBallOn } from './ballOn';
import { getPoints } from './points';

/**
 * Snookered (WPBSA S2 R17): no ball on can be hit full on both its edges in a straight line, because a ball not on
 * is in the way.
 *
 * @param ballsOn the unpotted balls on
 */
export function isSnookered(unpottedBalls: BallSet, ballsOn: BallSet): boolean {
    const cueBall = unpottedBalls.only('white').first();
    if (!cueBall) {
        return false;
    }
    const hidingBalls = unpottedBalls.not(cueBall).filter(ball => !ballsOn.only(ball).count());
    return ballsOn.reduce<boolean>(
        (snookered, objectBall) => snookered && hidingBalls.reduce<boolean>((hidden, hidingBall) => hidden || isPartiallyHiddenBehind(objectBall, cueBall, hidingBall), false),
        true,
    );
}

/**
 * Free ball (WPBSA S2 R13): after a foul the player is snookered on the balls of the colour.
 */
export function isFreeBall(unpottedBalls: BallSet, color: BallColor): boolean {
    return isSnookered(unpottedBalls, unpottedBalls.only(color));
}

/**
 * Whether the shot leaves the opponent snookered by the nominated ball (a free ball, WPBSA S3 R12(b)(ii) - unless
 * only the pink and the black are left; Six Reds Snooker R19(d), R11(a)(ix) - the colour nominated after a red).
 * Only a shot that scores nothing and leaves the nominated ball on the table.
 *
 * @param ballsLeft unpotted balls after the shot
 * @param nextBallOn the ball on of the opponent's shot
 */
export function leavesSnookerBehindNominatedBall(ballOn: SnookerBallOn, shotData: Shot, ballsLeft: BallSet, nextBallOn: SnookerBallOn | null): boolean {
    const nominated = getNominated(ballOn, shotData);
    if (!nextBallOn || !nominated || nominated.isPotted() || getPoints(ballOn, shotData) !== 0) {
        return false;
    }
    if (ballOn.kind === 'anyColor' && !isBallOn(ballOn, nominated)) {
        return false;
    }
    if (ballOn.kind === 'freeBall' && !ballsLeft.not('white').not('pink').not('black').count()) {
        return false;
    }

    const ballsOn = ballsLeft.filter(ball => ball.getBallType() !== 'white' && isBallOn(nextBallOn, ball));
    return ballsOn.count() > 0
        && isSnookered(ballsLeft, ballsOn)
        && !isSnookered(ballsLeft.not(nominated), ballsOn);
}
