import { LineArc } from '../classes/LineArc';
import type { SnookrGame } from '../classes/SnookrGame';
import type { XY } from './types';

/** The lines of the noses of the cushions around the table */
export interface Rails {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
}

/** A cushion further behind the cue ball than this does not disturb the hand (ball radii from the edge of the ball) */
const RAIL_REACH = 3;
/** The same for a ball behind the cue ball */
const BALL_REACH = 4;
/** A ball this far from the line of the cue is out of its way (ball radii, centre to line): half of it and of the cue */
const BALL_WIDTH = 1.25;

/**
 * How awkward the bridge (the hand under the cue) of the shot is (SNKR-127), 0: free … 1: the worst. The cue comes over
 * a cushion close behind the cue ball (the more straight off it the worse, along it there is room), or over a ball close
 * behind it: the cue is raised and little of the cue ball is left to hit. scripts/claudeRoutes.mjs has the same (a test
 * compares them).
 *
 * @param direction of the shot, any length
 * @param balls the others on the table
 */
export function bridgeTrouble(cueBall: XY, direction: XY, radius: number, rails: Rails, balls: readonly XY[]): number {
    const length = Math.hypot(direction.x, direction.y);
    if (!length) {
        return 0;
    }
    const dx = direction.x / length;
    const dy = direction.y / length;
    const near = (gap: number, reach: number): number => Math.min(1, Math.max(0, 1 - gap / radius / reach));
    // the cushion behind the cue ball on each axis: how close, and how straight off it the shot goes
    const across = near((dx > 0 ? cueBall.x - rails.x0 : rails.x1 - cueBall.x) - radius, RAIL_REACH) * Math.abs(dx);
    const along = near((dy > 0 ? cueBall.y - rails.y0 : rails.y1 - cueBall.y) - radius, RAIL_REACH) * Math.abs(dy);
    let trouble = Math.max(across, along);
    for (const ball of balls) {
        const x = cueBall.x - ball.x;
        const y = cueBall.y - ball.y;
        const behind = x * dx + y * dy;
        if (behind > 0 && Math.abs(x * dy - y * dx) < BALL_WIDTH * radius) {
            trouble = Math.max(trouble, near(Math.hypot(x, y) - 2 * radius, BALL_REACH));
        }
    }
    return trouble;
}

/** The noses of the cushions of the game: the long straight lines, not the short ones in the pockets */
export function railsOf(game: SnookrGame): Rails {
    const least = game.getTable().getTableWidth() / 4;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const element of game.getTableBoundary().getBoundaryElements()) {
        if (element instanceof LineArc) {
            continue;
        }
        const from = element.getP1();
        const to = element.getP2();
        const dx = Math.abs(to.getX() - from.getX());
        const dy = Math.abs(to.getY() - from.getY());
        if (dy > least && dx < 0.01 * dy) {
            xs.push(from.getX());
        } else if (dx > least && dy < 0.01 * dx) {
            ys.push(from.getY());
        }
    }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/** The trouble of a shot from the cue ball of the game to the point */
export function bridgeTroubleOf(game: SnookrGame, aimAt: XY): number {
    const cue = game.getCueBall();
    const xy = (ball: typeof cue): XY => ({ x: ball.getPosition().getX(), y: ball.getPosition().getY() });
    const at = xy(cue);
    const others = game.getBallSet().map(ball => ball).filter(ball => ball !== cue && !ball.isPotted()).map(xy);
    return bridgeTrouble(at, { x: aimAt.x - at.x, y: aimAt.y - at.y }, cue.getBallRadius(), railsOf(game), others);
}
