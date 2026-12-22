import type { Ball } from '../ball';
import { BallSet } from '../BallSet';
import type { Foul } from '../messages';
import { isBallOnHitFirst, isFoulPot } from './ballOn';
import type { SnookerBallOn, SnookerShot } from './ballOn';

/**
 * The fouls of the shot on the ball on: no ball hit or a ball not on hit first, the touching ball moved, the
 * opponent snookered by the nominated ball, the cue ball potted, balls not on potted.
 */
export function getFouls(ballOn: SnookerBallOn, shotData: SnookerShot): Foul[] {
    const fouls: Foul[] = [];
    const firstTouched = shotData.getFirstTouched();

    if (!firstTouched) {
        fouls.push({ kind: 'noBallHit' });
    } else if (!isBallOnHitFirst(ballOn, shotData)) {
        fouls.push({ kind: 'wrongBallFirst', hit: firstTouched, ballOn });
    }

    const pushedBall = shotData.getPushedBall();
    if (pushedBall) {
        fouls.push({ kind: 'pushedTouching', ball: pushedBall });
    }

    if (shotData.snookeredBehindNominated && firstTouched) {
        fouls.push({ kind: 'snookeredBehindNominated', ball: firstTouched, freeBall: ballOn.kind === 'freeBall' });
    }

    const potted = new BallSet(shotData.getBallsPotted());
    if (potted.first('white')) {
        fouls.push({ kind: 'cueBallPotted' });
    }

    const wrongPots: Ball[] = potted.not('white').filter(ball => isFoulPot(ballOn, ball, shotData)).toArray();
    if (wrongPots.length) {
        fouls.push({ kind: 'wrongPot', balls: wrongPots });
    }

    return fouls;
}
