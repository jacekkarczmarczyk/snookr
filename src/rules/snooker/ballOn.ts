import type { Ball, BallColor } from '../ball';
import type { Shot } from '../Shot';
import { getFirstTouchedPlayingAway } from '../touchingBall';

/**
 * The ball on in snooker: a red, the colour in sequence, any colour after a red (nominated), or a free ball - any
 * ball nominated as the given ball on (WPBSA S3 R12).
 */
export type SnookerBallOn =
    | { kind: 'red' }
    | { kind: 'color'; color: BallColor }
    | { kind: 'anyColor' }
    | { kind: 'freeBall'; color: BallColor };

/**
 * Who plays and on what ball.
 */
export interface Turn {
    readonly player: number;
    readonly ballOn: SnookerBallOn;
}

/**
 * The shot as the snooker rules judge it.
 */
export interface SnookerShot<B extends Ball = Ball> extends Shot<B> {
    /** The opponent was left snookered behind the nominated ball (a foul: WPBSA S3 R12(b)(ii), Six Reds R19(d)) */
    readonly snookeredBehindNominated?: boolean;
}

/**
 * The shot judged on the ball on: playing away from a touching ball on without hitting another ball counts as
 * hitting it (WPBSA S3 R8(c)(i)).
 */
export function judgedShot<B extends Ball>(shot: Shot<B>, ballOn: SnookerBallOn, snookeredBehindNominated = false): SnookerShot<B> {
    const firstTouched = getFirstTouchedPlayingAway(shot, ball => isBallOn(ballOn, ball));
    return {
        getCall: () => shot.getCall(),
        getFirstTouched: () => firstTouched,
        getBallsPotted: () => shot.getBallsPotted(),
        getTouchingBalls: () => shot.getTouchingBalls(),
        getPushedBall: () => shot.getPushedBall(),
        getLog: () => shot.getLog(),
        snookeredBehindNominated,
    };
}

/**
 * The ball on of the colour: a red or the colour in sequence.
 */
export function ballOnOfColor(color: BallColor): SnookerBallOn {
    return color === 'red' ? { kind: 'red' } : { kind: 'color', color };
}

/**
 * The ball on without the free ball: the free ball is only for the player who was fouled (WPBSA S3 R12(f)).
 */
export function withoutFreeBall(ballOn: SnookerBallOn): SnookerBallOn {
    return ballOn.kind === 'freeBall' ? ballOnOfColor(ballOn.color) : ballOn;
}

/**
 * Whether the ball may be hit first: on a free ball any ball may, the nominated one acts as the ball on.
 */
export function isBallOn(ballOn: SnookerBallOn, ball: Ball): boolean {
    const type = ball.getBallType();
    switch (ballOn.kind) {
        case 'red':
            return type === 'red';
        case 'color':
            return type === ballOn.color;
        case 'anyColor':
            return type !== 'red' && type !== 'white';
        case 'freeBall':
            return type !== 'white';
    }
}

/**
 * The nominated ball (WPBSA S2 R12): after a red the nominated colour, without a nomination the ball hit first acts
 * as the nominated ball; on a free ball (S3 R12(a)) the called ball or the ball hit first, when it is not the ball on
 * itself. Null when the ball on is known.
 */
export function getNominated(ballOn: SnookerBallOn, shotData: Shot): Ball | null {
    const called = shotData.getCall()?.ball;
    switch (ballOn.kind) {
        case 'anyColor':
            return called && isBallOn(ballOn, called) ? called : shotData.getFirstTouched();
        case 'freeBall': {
            const nominated = called ?? shotData.getFirstTouched();
            return nominated && nominated.getBallType() !== ballOn.color ? nominated : null;
        }
        default:
            return null;
    }
}

/**
 * Whether the cue ball hit a ball on first; false means a miss (WPBSA S2 R21(a)). After a red the nominated colour
 * must be hit first; on a free ball with a nomination the nominated ball or a ball on (S3 R12(b)(i)).
 */
export function isBallOnHitFirst(ballOn: SnookerBallOn, shotData: Shot): boolean {
    const first = shotData.getFirstTouched();
    if (!first) {
        return false;
    }
    switch (ballOn.kind) {
        case 'anyColor':
            return isBallOn(ballOn, first) && first === getNominated(ballOn, shotData);
        case 'freeBall': {
            const called = shotData.getCall()?.ball;
            return !called || first === called || first.getBallType() === ballOn.color;
        }
        default:
            return isBallOn(ballOn, first);
    }
}

/**
 * Whether potting this ball in this shot is a foul.
 */
export function isFoulPot(ballOn: SnookerBallOn, ball: Ball, shotData: Shot): boolean {
    switch (ballOn.kind) {
        case 'red':
            return ball.getBallType() !== 'red';
        case 'color':
            return ball.getBallType() !== ballOn.color;
        case 'anyColor':
            return ball !== getNominated(ballOn, shotData);
        case 'freeBall':
            return ball.getBallType() !== ballOn.color && ball !== getNominated(ballOn, shotData);
    }
}
