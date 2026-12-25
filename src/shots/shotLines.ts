import { pocketAim } from './pocketAim';
import type { PocketMouth } from './pocketAim';
import type { ApiPlanStep, ApiTable, XY } from '../api/types';

/**
 * The simplified ways of the balls to draw (SNKR-151, SNKR-152): straight lines, off the cushions as in a mirror, no
 * spin and no speed. The game rolls the balls a little otherwise; the lines tell the idea of the shot.
 */

/** The noses of the cushions */
export interface Bounds {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
}

type Side = keyof Bounds;

/** The side of the table with the rail of the number (table.rails, the rails called in bank pool) */
const RAIL_SIDES: Record<number, Side> = { 1: 'x0', 2: 'y0', 3: 'x1', 4: 'x1', 5: 'y1', 6: 'x0' };
const SIDES: readonly Side[] = ['x0', 'x1', 'y0', 'y1'];

export interface LineBall extends XY {
    radius: number;
}

export interface LineScene {
    bounds: Bounds;
    pockets: ApiTable['pockets'];
    /** The balls on the table by their ids, the potted ones left out (null) */
    balls: readonly (LineBall | null)[];
    /** The id of the cue ball */
    cue: number;
}

const minus = (a: XY, b: XY): XY => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: XY, b: XY): number => a.x * b.x + a.y * b.y;
const distance = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);

/** The point the distance from `from` on the way to `to` */
function towards(from: XY, to: XY, by: number): XY {
    const length = distance(from, to) || 1;
    return { x: from.x + (to.x - from.x) * by / length, y: from.y + (to.y - from.y) * by / length };
}

/** The noses of the cushions of the table: given in pool, else the furthest of the long straight cushions */
export function boundsOf({ pool, cushions, width, length }: ApiTable): Bounds {
    if (pool) {
        return { x0: pool.x0, x1: pool.x1, y0: pool.y0, y1: pool.y1 };
    }
    const lines = cushions.flatMap(cushion => cushion.kind === 'line' && distance(cushion.from, cushion.to) > width / 4 ? [cushion] : []);
    const along = (axis: 'x' | 'y'): number[] => lines.filter(({ from, to }) => Math.abs(from[axis] - to[axis]) < 0.01).map(({ from }) => from[axis]);
    const [xs, ys] = [along('x'), along('y')];
    return { x0: Math.min(...xs, width / 2), x1: Math.max(...xs, width / 2), y0: Math.min(...ys, length / 2), y1: Math.max(...ys, length / 2) };
}

/** Where the centre of the ball is when it touches the side */
function line(bounds: Bounds, side: Side, radius: number): number {
    return bounds[side] + (side === 'x0' || side === 'y0' ? radius : -radius);
}

function mirror(point: XY, side: Side, at: number): XY {
    return side[0] === 'x' ? { x: 2 * at - point.x, y: point.y } : { x: point.x, y: 2 * at - point.y };
}

/** The way off the sides in order, as in a mirror; null: there is none */
function offSides(from: XY, to: XY, sides: readonly Side[], bounds: Bounds, radius: number): XY[] | null {
    const way = [from];
    let at = from;
    for (let index = 0; index < sides.length; index++) {
        const side = sides[index];
        const axis = side[0] as 'x' | 'y';
        const other = axis === 'x' ? 'y' : 'x';
        const image = sides.slice(index).reduceRight((point, each) => mirror(point, each, line(bounds, each, radius)), to);
        const part = (line(bounds, side, radius) - at[axis]) / (image[axis] - at[axis]);
        const along = at[other] + (image[other] - at[other]) * part;
        const [low, high] = [line(bounds, `${other}0`, radius), line(bounds, `${other}1`, radius)];
        if (!(part >= 0 && part <= 1) || along < low || along > high) {
            return null;
        }
        at = axis === 'x' ? { x: line(bounds, side, radius), y: along } : { x: along, y: line(bounds, side, radius) };
        way.push(at);
    }
    return [...way, to];
}

const sidesOf = (rails: readonly number[] | undefined): Side[] => (rails ?? []).flatMap(rail => RAIL_SIDES[rail] ?? []);

/** Whether a ball stands in the way */
function blocked(way: readonly XY[], radius: number, { balls }: LineScene, own: readonly (LineBall | null)[]): boolean {
    return way.slice(1).some((to, index) => {
        const from = way[index];
        const length = distance(from, to) || 1;
        return balls.some(ball => {
            if (!ball || own.includes(ball)) {
                return false;
            }
            const part = Math.max(0, Math.min(1, dot(minus(ball, from), minus(to, from)) / length ** 2));
            return distance(ball, { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }) < ball.radius + radius - 0.01;
        });
    });
}

/** The way of the ball into the pocket off the sides, through the mouth clear of the jaws (SNKR-88) */
function toPocket(ball: LineBall, pocket: ApiTable['pockets'][number], sides: readonly Side[], bounds: Bounds): XY[] | null {
    const { mouth } = pocket;
    const aimFrom = (from: XY): XY => {
        if (!mouth) {
            return towards(pocket, from, pocket.radius * 0.75);
        }
        const { x, y } = pocketAim(from, mouth, ball.radius);
        return { x, y };
    };
    // the point in the mouth goes by where the ball comes from: the last cushion, and the other way round
    let way = offSides(ball, mouth ? { x: (mouth.from.x + mouth.to.x) / 2, y: (mouth.from.y + mouth.to.y) / 2 } : pocket, sides, bounds, ball.radius);
    for (let round = 0; round < 3 && way; round++) {
        way = offSides(ball, aimFrom(way[way.length - 2]), sides, bounds, ball.radius);
    }
    return way && [{ x: ball.x, y: ball.y }, ...way.slice(1)];
}

/** Where the centre of a ball of the radius is when it sends the ball there */
const ghost = (ball: LineBall, to: XY, radius: number): XY => towards(ball, to, -(ball.radius + radius));

/** How far from full the ball is hit, 0 … π */
function cut(from: XY, contact: XY, ball: XY): number {
    const [a, b] = [minus(contact, from), minus(ball, contact)];
    return Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y) || 1))));
}

/** Of the ways off one cushion the one not blocked with the fullest hit, else the first there is */
function bestOff<T extends { way: XY[]; blocked: boolean; cut: number }>(ways: readonly (T | null)[]): T | null {
    return ways.filter(way => way !== null).sort((a, b) => Number(a.blocked) - Number(b.blocked) || a.cut - b.cut)[0] ?? null;
}

/**
 * The ways of the object balls in a step of the plan, the one to the pocket last. The way of the cue ball is not drawn:
 * the cue shows it, and the plan says only where the cue ball should stop.
 *
 * @param from where the cue ball plays it from (null: not known), to choose the cushion of a bank
 */
export function stepLines(step: ApiPlanStep, from: XY | null, scene: LineScene): XY[][] {
    const { bounds, balls } = scene;
    const ball = balls[step.ball];
    if (!ball) {
        return [];
    }
    const cueRadius = balls[scene.cue]?.radius ?? ball.radius;
    // off the first ball of a carom it is the cue ball that goes on
    const via = step.kind === 'carom' ? [] : (step.via ?? []).flatMap(id => balls[id] ?? []);
    const pocket = step.pocket === undefined ? undefined : scene.pockets[step.pocket];
    const own = [ball, ...via, balls[scene.cue]];

    let last: XY[] | null = null;
    if (pocket) {
        const direct = toPocket(ball, pocket, [], bounds);
        const sides = sidesOf(step.rails);
        if (sides.length) {
            last = toPocket(ball, pocket, sides, bounds);
        } else if (step.kind === 'bank') {
            last = bestOff(SIDES.map(side => {
                const way = toPocket(ball, pocket, [side], bounds);
                const fits = way && (!pocket.mouth || pocketAim(way[way.length - 2], pocket.mouth, ball.radius).clearance > 0);
                return way && { way, blocked: !fits || blocked(way, ball.radius, scene, own), cut: from ? cut(from, ghost(ball, way[1], cueRadius), ball) : distance(way[0], way[1]) };
            }))?.way ?? null;
        }
        last ??= direct;
    }

    const ways: XY[][] = last ? [last] : [];
    // where the centre of the ball that comes has to be when it touches, back from the pocket to the first ball
    let hit = ball;
    let next: XY | null = last && last[1];
    for (const before of [...via].reverse()) {
        const goal: XY = next ? ghost(hit, next, before.radius) : towards(hit, before, hit.radius + before.radius);
        ways.unshift([{ x: before.x, y: before.y }, goal]);
        hit = before;
        next = goal;
    }
    return ways;
}

/** How far the ray goes to the mouth between the tips of the jaws; Infinity: past it */
function toLine(at: XY, d: XY, { from, to }: PocketMouth): number {
    const e = minus(to, from);
    const cross = d.x * e.y - d.y * e.x;
    const a = minus(from, at);
    const way = (a.x * e.y - a.y * e.x) / cross;
    const part = (a.x * d.y - a.y * d.x) / cross;
    return way > 0 && part > 0 && part < 1 ? way : Infinity;
}

/**
 * What the cue ball sent at the point touches first (SNKR-159): where its centre is then, and the id of the ball (null: a
 * cushion). null: nothing, it goes straight into a pocket.
 */
export function firstContact(aimAt: XY, scene: LineScene): { at: XY; ball: number | null } | null {
    const cue = scene.balls[scene.cue];
    if (!cue || distance(cue, aimAt) < 1e-6) {
        return null;
    }
    const d = towards({ x: 0, y: 0 }, minus(aimAt, cue), 1);
    const toX = d.x ? (line(scene.bounds, d.x > 0 ? 'x1' : 'x0', cue.radius) - cue.x) / d.x : Infinity;
    const toY = d.y ? (line(scene.bounds, d.y > 0 ? 'y1' : 'y0', cue.radius) - cue.y) / d.y : Infinity;
    const toMouth = scene.pockets.map(({ mouth }) => mouth ? toLine(cue, d, mouth) : Infinity).find(Number.isFinite);
    let far = toMouth ?? Math.max(0, Math.min(toX, toY));
    let hit: number | null = null;
    scene.balls.forEach((ball, id) => {
        if (!ball || ball === cue) {
            return;
        }
        const to = minus(ball, cue);
        const along = dot(to, d);
        const aside = Math.abs(to.x * d.y - to.y * d.x);
        const reach = ball.radius + cue.radius;
        const touches = along - Math.sqrt(Math.max(0, reach ** 2 - aside ** 2));
        if (along > 0 && aside < reach && touches < far) {
            far = Math.max(0, touches);
            hit = id;
        }
    });
    return hit === null && toMouth !== undefined ? null : { at: { x: cue.x + d.x * far, y: cue.y + d.y * far }, ball: hit };
}
