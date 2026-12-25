import { LineArc } from '../classes/LineArc';
import { Point } from '../classes/Point';
import type { SnookrGame } from '../classes/SnookrGame';
import { railLines } from '../classes/snookrPoolTable';
import type { ThoughtOnTable } from '../classes/SnookrRenderer';
import { pocketMouths } from './pocketAim';
import { boundsOf, firstContact } from './shotLines';
import type { LineScene } from './shotLines';
import { rollTime, shotWays } from './shotWays';
import type { SimulatedShot } from './simulateShot';
import type { ApiCushion, ApiPocket, ApiTable, XY } from './types';

/** % of the strongest shot: a shot not known yet how hard it will be played (Claude thinks about it, a human aims it) */
export const THOUGHT_POWER = 30;

/** The same in the opening break of a pool game, played as hard as it goes: at THOUGHT_POWER the cue ball stays at the rack */
const BREAK_POWER = 100;

/** The ways of the balls as they are drawn on the table, without the look */
export type ThoughtWays = Omit<ThoughtOnTable, 'look' | 'since'> & {
    /** Followed to the end, not only as far as there was time */
    whole: boolean;
};

/**
 * Where the balls would go in the shot, by the physics of the game (SNKR-164); in the opening break only the cue ball,
 * to the ball it hits and after that (SNKR-170)
 *
 * @param shot without the power: not known yet
 * @param outOfTime see shotWays
 */
export function thoughtWays(game: SnookrGame, shot: Omit<SimulatedShot, 'power'> & { power?: number }, outOfTime?: () => boolean): ThoughtWays {
    const balls = game.getBallSet().map(ball => ball);
    const scene = lineScene(game, shot.cueBallAt);
    const length = scene.bounds.y1 - scene.bounds.y0;
    const opening = isOpening(game);
    const power = shot.power ?? (opening && game.getTable().getPoolLayout() ? BREAK_POWER : THOUGHT_POWER);
    const ways = shotWays(game, { ...shot, power }, length, opening, outOfTime);
    const contact = firstContact(shot.aimAt, scene);
    return {
        ...ways,
        balls: ways.balls.map(({ id, ...way }) => ({ ...way, ball: balls[id] })),
        radius: game.getCueBall().getBallRadius(),
        rolls: rollTime(ways, length),
        length,
        over: [...scene.balls.flatMap(ball => ball ?? []), ...(contact ? [contact.at] : [])],
    };
}

/** No ball has been moved yet: all but the cue ball are where a frame starts, whichever of them is where */
function isOpening(game: SnookrGame): boolean {
    const balls = game.getBallSet().map(ball => ball).filter(ball => ball !== game.getCueBall());
    return balls.every(ball => !ball.isPotted() && balls.some(other => other.getInitialPosition().getDistance(ball.getPosition()) < ball.getBallRadius() / 2));
}

/**
 * The ghost ball of a shot: where the cue ball first touches a ball or a cushion (SNKR-159); none so near that it
 * would lie on the cue ball
 */
export function ghostOf(game: SnookrGame, aimAt: XY, cueBallAt?: XY): Point | null {
    const contact = firstContact(aimAt, lineScene(game, cueBallAt));
    if (!contact) {
        return null;
    }
    const ghost = Point.create(contact.at.x, contact.at.y);
    const cueBall = game.getCueBall();
    const from = cueBallAt ? Point.create(cueBallAt.x, cueBallAt.y) : cueBall.getPosition();
    return ghost.getDistance(from) < 2 * cueBall.getBallRadius() ? null : ghost;
}

/**
 * The table and the balls for the lines drawn on it (SNKR-151, SNKR-152)
 *
 * @param cueBallAt the cue ball in hand taken as if it were there (SNKR-162)
 */
export function lineScene(game: SnookrGame, cueBallAt?: XY): LineScene {
    const table = serializeTable(game);
    const balls = game.getBallSet().map(ball => ball);
    return {
        bounds: boundsOf(table),
        pockets: table.pockets,
        balls: balls.map(ball => ball.isPotted() ? null : { ...(cueBallAt && ball === game.getCueBall() ? cueBallAt : xy(ball.getPosition())), radius: ball.getBallRadius() }),
        cue: balls.indexOf(game.getCueBall()),
    };
}

export function serializeTable(game: SnookrGame): ApiTable {
    const table = game.getTable();
    const width = table.getTableWidth();
    const length = table.getTableLength();
    const pockets: ApiPocket[] = table.getTablePots().getPots().map((pot, id) => {
        const center = pot.getCenter();
        const y = center.getY();
        return {
            id,
            x: center.getX(),
            y,
            radius: pot.getRadius(),
            // the table x grows up the screen, the table y to the right
            along: Math.abs(y - length / 2) < length / 6 ? 'middle' : y < length / 2 ? 'left' : 'right',
            across: center.getX() > width / 2 ? 'top' : 'bottom',
        };
    });
    const cushions: ApiCushion[] = game.getTableBoundary().getBoundaryElements().map(element => element instanceof LineArc
        ? { kind: 'arc', center: xy(element.getCenter()), radius: element.getRadius() }
        : { kind: 'line', from: xy(element.getP1()), to: xy(element.getP2()) });
    // the jaws of each pocket, to aim through its mouth and not at its centre behind the cushion (SNKR-88)
    const mouths = pocketMouths(pockets, cushions.filter(cushion => cushion.kind === 'arc'));
    pockets.forEach((pocket, index) => {
        const mouth = mouths[index];
        if (mouth) {
            pocket.mouth = mouth;
        }
    });
    const layout = table.getPoolLayout();
    const rails = layout ? Object.fromEntries(Object.entries(railLines(layout)).map(([rail, [from, to]]) => [rail, [xy(from), xy(to)] as [XY, XY]])) : null;
    return {
        width,
        length,
        pockets,
        cushions,
        d: layout ? null : { center: xy(table.getDCenter()), radius: table.getDRadius() },
        pool: layout ? {
            x0: layout.x0,
            x1: layout.x1,
            y0: layout.y0,
            y1: layout.y1,
            headStringY: layout.headStringY,
            baulkY: layout.baulkY,
            breakBox: layout.breakBox,
            breakEnds: layout.breakEnds,
            footSpot: xy(layout.footSpot),
            headSpot: xy(layout.headSpot),
        } : null,
        rails,
    };
}

function xy(point: Point): XY {
    return { x: point.getX(), y: point.getY() };
}
