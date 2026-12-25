import type { OfferedHit, OfferedPot, Offers } from '../../../scripts/claudeOffers.mjs';
import { throwOf } from '../../../scripts/claudeRoutes.mjs';
import { TRANSFER, CUSHION_KEPT, segmentDistance } from '../../../scripts/claudeShots.mjs';
import { pocketAim } from '../../shots/pocketAim';
import { boundsOf } from '../../shots/shotLines';
import type { Bounds } from '../../shots/shotLines';
import { ratioOf } from '../../commentary/tableFacts';
import type { ApiBall, ApiState, XY } from '../../api/types';
import { nameOf } from './turnText';

/*
 * What Claude is offered to play on a snooker table (SNKR-182), by plain geometry as on a pool table (claudeShots.mjs):
 * the clean pots with the power that takes the ball to the pocket, their chance for the hand of the player, and a legal
 * hit without a pot.
 */

/**
 * The cue ball rolls so much times p² of its diameters to a stop, p in % of the strongest shot, which goes by the size of
 * the table (measured in the game: 0.75 on the 12 ft table, 0.38 on the 9 ft one)
 */
export function rollOf({ maxShotPower }: Pick<ApiState, 'maxShotPower'>): number {
    return 0.75 * (maxShotPower / 8.5) ** 2;
}

/** Over the least power that pots, for the error of the hand */
const POT_MARGIN = 1.15;
/** Over the least power that reaches the ball, straight and off a cushion */
const HIT_MARGIN = 1.15;
const KICK_MARGIN = 1.4;
/** A hit goes on so many diameters after it reached the ball */
const HIT_ON = 3;
const [MIN_POWER, MAX_POWER] = [2, 50];
/** The thinnest cut offered (degrees) */
const MAX_CUT = 65;
/**
 * The big round jaws send in a ball that touches them (SNKR-217): so much of their radius is room too, and of the balls
 * that come there this part falls. Fitted to 1470 pots played with the hands of the club player and the pro
 */
const JAWS_GIVE = 0.55;
const JAWS_FALL = 0.85;
/** The least room for a ball to go in */
const LEAST_ROOM = 0.05;
/** A pot less likely than this is not recommended */
const LEAST_CHANCE = 0.45;
/** Where on the ball a hit may go to: across it, in its radii */
const ACROSS = [0, 0.6, -0.6, 1.2, -1.2, 1.6, -1.6];
/** The cushion turns the ball wider than a mirror (claudeShots.mjs) */
const KEEP = 0.88;
const VALUES: Record<string, number> = { red: 1, yellow: 2, green: 3, brown: 4, blue: 5, pink: 6, black: 7 };

const far = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);
const round = (value: number, digits = 3): number => Math.round(value * 10 ** digits) / 10 ** digits;
const roundXY = ({ x, y }: XY): XY => ({ x: round(x), y: round(y) });
const powerFor = (state: ApiState, diameters: number, margin: number): number => round(Math.min(MAX_POWER, Math.max(MIN_POWER, margin * Math.sqrt(diameters / rollOf(state)))), 1);

/** The part of the shots within so many usual errors */
function within(errors: number): number {
    // the normal distribution (Abramowitz and Stegun 7.1.25)
    const x = errors / Math.SQRT2;
    const t = 1 / (1 + 0.47047 * x);
    return 1 - (0.3480242 * t - 0.0958798 * t ** 2 + 0.7478556 * t ** 3) * Math.exp(-x * x);
}

interface Table {
    state: ApiState;
    bounds: Bounds;
    cue: ApiBall;
    /** The balls on the table but the cue ball */
    balls: ApiBall[];
    on: ApiBall[];
}

function isClear({ balls }: Table, from: XY, to: XY, own: readonly ApiBall[], radius: number): boolean {
    return balls.every(ball => own.includes(ball) || segmentDistance(ball, from, to) >= ball.radius + radius);
}

/** Where the cue ball may be: where it is, in hand a grid in the D */
function placesOf({ state, cue, balls }: Table): XY[] {
    const d = state.table!.d;
    if (state.turn.phase !== 'inHand' || !d) {
        return [cue];
    }
    // the half of the D towards the nearer end of the table
    const side = d.center.y > state.table!.length / 2 ? 1 : -1;
    const places: XY[] = [];
    for (let across = -0.95; across <= 0.96; across += 0.19) {
        for (let back = 0.02; back <= 0.9; back += 0.2) {
            const place = { x: d.center.x + across * d.radius, y: d.center.y + side * back * d.radius };
            if (Math.hypot(across, back) < 0.96 && balls.every(ball => far(ball, place) > (ball.radius + cue.radius) * 1.05)) {
                places.push(place);
            }
        }
    }
    return places;
}

/**
 * Where to aim so that the ball goes along u: the friction throws it off the line of the centres to the side the cue ball
 * goes on to, so the ghost ball is turned around the ball the other way (SNKR-228)
 */
function aimOf(state: ApiState, ball: ApiBall, u: XY, reach: number, from: XY, cut: number, power: number): XY {
    const ghost = { x: ball.x - u.x * reach, y: ball.y - u.y * reach };
    const side = Math.sign(u.x * (ghost.y - from.y) - u.y * (ghost.x - from.x));
    const turn = -side * throwOf(cut, power, far(from, ghost), state.maxShotPower) * Math.PI / 180;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    return { x: ball.x - (u.x * cos - u.y * sin) * reach, y: ball.y - (u.x * sin + u.y * cos) * reach };
}

function potsOf(table: Table, player: number): (OfferedPot & { chance: number; value: number })[] {
    const { state, cue, on, bounds } = table;
    const errors = state.players[player].claude?.errors ?? { aim: 0, aimPerPower: 0, eye: 0, power: 0, spin: 0, bridge: 0, blunder: 0 };
    const inHand = state.turn.phase === 'inHand';
    const places = placesOf(table);
    const diameter = 2 * cue.radius;
    return on.flatMap(ball => state.table!.pockets.flatMap(pocket => {
        const { mouth } = pocket;
        const goal = mouth ? pocketAim(ball, mouth, ball.radius) : { x: pocket.x, y: pocket.y, clearance: pocket.radius - ball.radius };
        const ballWay = far(ball, goal);
        const roomWithJaws = goal.clearance + JAWS_GIVE * (mouth?.radius ?? 0);
        if (roomWithJaws < LEAST_ROOM ||!isClear(table, ball, goal, [ball], ball.radius)) {
            return [];
        }
        const u = { x: (goal.x - ball.x) / ballWay, y: (goal.y - ball.y) / ballWay };
        const ghost = { x: ball.x - u.x * (ball.radius + cue.radius), y: ball.y - u.y * (ball.radius + cue.radius) };
        const pots = places.flatMap(from => {
            const cueWay = far(from, ghost);
            const cut = Math.acos(Math.max(-1, Math.min(1, ((ghost.x - from.x) * u.x + (ghost.y - from.y) * u.y) / (cueWay || 1)))) * 180 / Math.PI;
            if (cueWay < cue.radius || cut > MAX_CUT || !isClear(table, from, ghost, [ball], cue.radius)) {
                return [];
            }
            const power = powerFor(state, ballWay / diameter / (TRANSFER * Math.cos(cut * Math.PI / 180) ** 2) + cueWay / diameter, POT_MARGIN);
            // the cue on the cushion: the hand cannot hit the ball as it wants to
            const edge = Math.min(from.x - bounds.x0, bounds.x1 - from.x, from.y - bounds.y0, bounds.y1 - from.y) < 1.5 * diameter ? 0.9 : 1;
            const comesInto = (room: number): number => room > 0 ? within(ratioOf({ room, ballWay, cueWay, cut, radius: ball.radius }, errors)) : 0;
            const clean = comesInto(goal.clearance);
            const chance = round((clean + JAWS_FALL * (comesInto(roomWithJaws) - clean)) * edge, 2);
            return [{
                ball: ball.id, number: ball.number, name: nameOf(ball), pocket: pocket.id, pocketName: `${pocket.along}-${pocket.across}`,
                aim: roundXY(aimOf(state, ball, u, ball.radius + cue.radius, from, cut, power)), power, cut: round(cut, 1), chance, difficulty: round(Math.min(1, 0.1 + cut / 70 + ballWay / diameter / 60), 2),
                value: VALUES[ball.type] ?? 1,
                ...(inHand ? { place: roundXY(from) } : {}),
            }];
        });
        // in hand the surest place, of those as sure one with an angle for the next ball
        pots.sort((a, b) => b.chance - a.chance || Math.abs(a.cut - 15) - Math.abs(b.cut - 15));
        return pots.slice(0, 1);
    }));
}

/** A ball on touched, without a pot: straight, on its edge when the middle is hidden, else off a cushion */
function hitOf(table: Table): OfferedHit | null {
    const { cue, on, bounds, state } = table;
    const diameter = 2 * cue.radius;
    const from = placesOf(table)[0] ?? cue;
    const hits: (OfferedHit & { way: number })[] = [];
    for (const ball of on) {
        const way = far(from, ball);
        const u = { x: (ball.x - from.x) / way, y: (ball.y - from.y) / way };
        const across = ACROSS.find(part => {
            const point = { x: ball.x - u.y * part * ball.radius, y: ball.y + u.x * part * ball.radius };
            return isClear(table, from, point, [ball], cue.radius);
        });
        if (across !== undefined) {
            const aim = { x: ball.x - u.y * across * ball.radius, y: ball.y + u.x * across * ball.radius };
            hits.push({ ball: ball.id, number: ball.number, name: nameOf(ball), aim: roundXY(aim), power: powerFor(state, way / diameter + HIT_ON, HIT_MARGIN), cushions: 0, way });
        }
    }
    if (!hits.length) {
        for (const ball of on) {
            for (const side of ['x0', 'x1', 'y0', 'y1'] as const) {
                const axis = side[0] as 'x' | 'y';
                const other = axis === 'x' ? 'y' : 'x';
                const at = bounds[side] + (side[1] === '0' ? cue.radius : -cue.radius);
                const [ballOff, cueOff] = [ball[axis] - at, from[axis] - at];
                const part = cueOff / (cueOff + ballOff / KEEP || 1);
                const point = { [axis]: at, [other]: from[other] + (ball[other] - from[other]) * part } as unknown as XY;
                const nearPocket = state.table!.pockets.some(pocket => far(pocket, point) < 2 * pocket.radius);
                if (nearPocket || !isClear(table, from, point, [], cue.radius) || !isClear(table, point, ball, [ball], cue.radius)) {
                    continue;
                }
                const [there, on] = [far(from, point) / diameter, far(point, ball) / diameter];
                hits.push({ ball: ball.id, number: ball.number, name: nameOf(ball), aim: roundXY(point), power: powerFor(state, there + (on + HIT_ON) / CUSHION_KEPT, KICK_MARGIN), cushions: 1, way: (there + on) * diameter });
            }
        }
    }
    const best = hits.sort((a, b) => a.way - b.way)[0];
    return best ? { ball: best.ball, number: best.number, name: best.name, aim: best.aim, power: best.power, cushions: best.cushions } : null;
}

export function snookerOffers(state: ApiState, player: number): Offers {
    const cue = state.balls.find(ball => ball.type === 'white')!;
    const balls = state.balls.filter(ball => !ball.potted && ball !== cue);
    const table: Table = { state, bounds: boundsOf(state.table!), cue, balls, on: balls.filter(ball => ball.legalFirst) };
    // what a pot is worth: a sure colour before a dear one that is likely missed
    const worth = ({ chance, value }: { chance: number; value: number }): number => chance ** 2 * (4 + value);
    const pots = potsOf(table, player).sort((a, b) => worth(b) - worth(a));
    const choice = pots.find(({ chance }) => chance >= LEAST_CHANCE) ?? null;
    const hit = hitOf(table);
    const thought = [...pots.slice(0, 3), ...(hit && !pots.length ? [hit] : [])];
    return {
        pots,
        routes: [],
        choice,
        last: balls.length === 1 && choice !== null,
        hit,
        considered: thought.map(({ aim, power, ...rest }) => ({ aimAt: aim, power, ...('place' in rest && rest.place ? { cueBallAt: rest.place } : {}) })),
    };
}
