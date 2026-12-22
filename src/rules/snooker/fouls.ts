import type { Ball } from '../ball';
import type { Foul } from '../messages';
import type { Shot } from '../Shot';
import { ballOnOf } from './ballOn';
import type { Rule } from './Rule';
import { RuleFreeBall } from './RuleFreeBall';

/**
 * The fouls of the shot under the rule: no ball hit or a ball not on hit first, the touching ball moved, the
 * opponent snookered by the nominated ball, the cue ball potted, balls not on potted.
 */
export function getFouls(rule: Rule, shotData: Shot): Foul[] {
    const fouls: Foul[] = [];
    const firstTouched = shotData.getFirstTouched();

    if (!firstTouched) {
        fouls.push({ kind: 'noBallHit' });
    } else if (!rule.isBallOnHitFirst(shotData)) {
        fouls.push({ kind: 'wrongBallFirst', hit: firstTouched, ballOn: ballOnOf(rule) });
    }

    const pushedBall = shotData.getPushedBall();
    if (pushedBall) {
        fouls.push({ kind: 'pushedTouching', ball: pushedBall });
    }

    if (shotData.isFreeBallSnooker() && firstTouched) {
        fouls.push({ kind: 'snookeredBehindNominated', ball: firstTouched, freeBall: rule instanceof RuleFreeBall });
    }

    const potted = shotData.getBallsPotted();
    if (potted.first('white')) {
        fouls.push({ kind: 'cueBallPotted' });
    }

    const wrongPots: Ball[] = potted.not('white').filter(ball => rule.isFoulPot(ball, shotData)).toArray();
    if (wrongPots.length) {
        fouls.push({ kind: 'wrongPot', balls: wrongPots });
    }

    return fouls;
}
