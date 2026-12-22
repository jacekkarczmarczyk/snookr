import type { BallColor } from '../ball';
import { BallSet } from '../BallSet';
import type { Shot } from '../Shot';
import { ballOnOfColor } from './ballOn';
import type { Turn } from './ballOn';
import { getBallsToRespot, getPoints, isFreeBallOnPotted } from './points';
import { isFreeBall } from './snookered';

/** The colours in sequence after the reds (WPBSA S3 R3(h)(iii)) */
const NEXT_COLOR: Partial<Record<BallColor, BallColor>> = {
    yellow: 'green',
    green: 'brown',
    brown: 'blue',
    blue: 'pink',
    pink: 'black',
};

/**
 * After a foul the other player plays the red, or the colour when no red is left; a free ball when snookered on it
 * (WPBSA S3 R12).
 */
function afterFoul(player: number, ballsAfter: BallSet, color: BallColor): Turn {
    const next = ballsAfter.only('red').count() ? 'red' : color;
    return {
        player: 1 - player,
        ballOn: isFreeBall(ballsAfter, next) ? { kind: 'freeBall', color: next } : ballOnOfColor(next),
    };
}

/**
 * The colour in sequence potted: the next colour, the black ends the frame (null).
 */
function afterColorPotted(player: number, color: BallColor): Turn | null {
    const next = NEXT_COLOR[color];
    return next ? { player, ballOn: { kind: 'color', color: next } } : null;
}

/**
 * The turn of the next shot played from the position left, null when the frame is over (after a foul the other
 * player also has other choices: the offender plays again, or the position is restored after a miss).
 *
 * @param ballsLeft the unpotted balls after the shot
 */
export function nextTurn(turn: Turn, shotData: Shot, ballsLeft: BallSet): Turn | null {
    const { player, ballOn } = turn;
    const points = getPoints(ballOn, shotData);
    const ballsAfter = new BallSet().add(ballsLeft).add(getBallsToRespot(ballOn, shotData));
    const scorer = points ? player : 1 - player;

    switch (ballOn.kind) {
        case 'red':
            if (points < 0) {
                return afterFoul(player, ballsAfter, 'yellow');
            }
            // WPBSA S3 R3(h)(i): after a red the player plays a colour of their choice
            return points ? { player, ballOn: { kind: 'anyColor' } } : { player: 1 - player, ballOn };
        case 'anyColor':
            if (points < 0) {
                return afterFoul(player, ballsAfter, 'yellow');
            }
            // WPBSA S3 R3(h)(ii)-(iii): the reds again, after the last red the colours from the yellow
            return { player: scorer, ballOn: ballOnOfColor(ballsAfter.only('red').count() ? 'red' : 'yellow') };
        case 'color':
            if (points === 0) {
                return { player: 1 - player, ballOn };
            }
            // WPBSA S3 R4(a): with the black alone the first pot or foul ends the frame
            if (ballOn.color === 'black') {
                return null;
            }
            return points > 0 ? afterColorPotted(player, ballOn.color) : afterFoul(player, ballsAfter, ballOn.color);
        case 'freeBall': {
            const { color } = ballOn;
            if (color === 'red') {
                if (points < 0) {
                    return afterFoul(player, ballsAfter, 'yellow');
                }
                return points ? { player, ballOn: { kind: 'anyColor' } } : { player: 1 - player, ballOn: { kind: 'red' } };
            }
            if (points > 0 && isFreeBallOnPotted(color, shotData)) {
                // WPBSA S3 R12(d), (e): the colour on stays off the table, the next colour is on
                return afterColorPotted(player, color);
            }
            if (points >= 0) {
                return { player: scorer, ballOn: { kind: 'color', color } };
            }
            // a foul: the same colour is on
            return color === 'black' ? null : afterFoul(player, ballsAfter, color);
        }
    }
}
