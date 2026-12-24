import { pocketAim } from './pocketAim';
import type { PocketMouth } from './pocketAim';
import type { ApiPlanStep, ApiTable, XY } from './types';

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

export interface StepLines {
    /** The way of the cue ball to the first ball ([]: not known where it plays from) */
    cue: XY[];
    /** The ways of the object balls, the one to the pocket last */
    balls: XY[][];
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
 * The lines of a step of the plan.
 *
 * @param from where the cue ball plays it from (null: not known)
 */
export function stepLines(step: ApiPlanStep, from: XY | null, scene: LineScene): StepLines {
    const { bounds, balls } = scene;
    const ball = balls[step.ball];
    const cueRadius = balls[scene.cue]?.radius ?? ball?.radius ?? 1;
    if (!ball) {
        return { cue: [], balls: [] };
    }
    const via = (step.via ?? []).flatMap(id => balls[id] ?? []);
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
    // where the centre of the ball that comes has to be when it touches, back from the pocket to the cue ball
    let contact: XY | null;
    let hit = ball;
    if (step.kind === 'carom' && via.length) {
        // the cue ball goes on off the first ball: along the tangent, as a sliding one does
        const goal = last ? ghost(ball, last[1], cueRadius) : ball;
        hit = via[0];
        contact = from && tangentContact(from, hit, goal, cueRadius);
        ways.unshift([contact ?? { x: hit.x, y: hit.y }, goal]);
    } else {
        let next: XY | null = last && last[1];
        for (const before of [...via].reverse()) {
            const goal: XY = next ? ghost(hit, next, before.radius) : towards(hit, before, hit.radius + before.radius);
            ways.unshift([{ x: before.x, y: before.y }, goal]);
            hit = before;
            next = goal;
        }
        contact = next && ghost(hit, next, cueRadius);
    }
    if (!from) {
        return { cue: [], balls: ways };
    }
    const start = { x: from.x, y: from.y };
    const end = contact ?? towards(hit, from, hit.radius + cueRadius);
    const sides = sidesOf(step.cueRails);
    const kick = sides.length
        ? offSides(start, end, sides, bounds, cueRadius)
        : step.kind === 'kick'
            ? bestOff(SIDES.map(side => {
                const way = offSides(start, end, [side], bounds, cueRadius);
                return way && { way, blocked: blocked(way, cueRadius, scene, own), cut: cut(way[1], end, hit) };
            }))?.way
            : null;
    return { cue: kick ?? [start, end], balls: ways };
}

/** Where the cue ball touches the ball when it goes on from there to the goal along the tangent */
function tangentContact(from: XY, ball: LineBall, goal: XY, radius: number): XY | null {
    const reach = ball.radius + radius;
    const far = distance(ball, goal);
    if (far <= reach) {
        return null;
    }
    const open = Math.acos(reach / far);
    const straight = Math.atan2(goal.y - ball.y, goal.x - ball.x);
    return [straight + open, straight - open]
        .map(angle => ({ x: ball.x + reach * Math.cos(angle), y: ball.y + reach * Math.sin(angle) }))
        .filter(contact => dot(minus(contact, from), minus(ball, contact)) > 0)
        .sort((a, b) => cut(from, a, ball) - cut(from, b, ball))[0] ?? null;
}

/** The lines of a shot the player only thinks about: the cue ball to the first ball, this ball on, the cue ball after it */
export interface TryLines {
    cue: XY[];
    ball: XY[];
    /** Where the cue ball goes off the ball ([]: nowhere, a stop shot) */
    after: XY[];
}

/**
 * So many cushions a line follows: of the cue ball before it hits a ball, of the ball hit, of the cue ball after it (only
 * where it goes off: further on it would cross the other lines)
 */
const TRY_CUSHIONS = { cue: 3, ball: 1, after: 0 };

/** The cue ball slower than this part of its speed after the contact stays about there: no line */
const STOPPED = 0.08;

/** The straight way of a ball: till another ball, a pocket or the last cushion */
function follow(start: LineBall, towardsPoint: XY, cushions: number, scene: LineScene, gone: readonly (LineBall | null)[]): { way: XY[]; hit: LineBall | null } {
    const { radius } = start;
    const way: XY[] = [{ x: start.x, y: start.y }];
    let at: XY = way[0];
    let d = towards({ x: 0, y: 0 }, minus(towardsPoint, start), 1);
    for (let bounces = 0; ; bounces++) {
        const toX = d.x ? (line(scene.bounds, d.x > 0 ? 'x1' : 'x0', radius) - at.x) / d.x : Infinity;
        const toY = d.y ? (line(scene.bounds, d.y > 0 ? 'y1' : 'y0', radius) - at.y) / d.y : Infinity;
        const toCushion = Math.max(0, Math.min(toX, toY));
        const toMouth = scene.pockets.map(({ mouth }) => mouth ? toLine(at, d, mouth) : Infinity).find(Number.isFinite) ?? null;
        const end = toMouth ?? toCushion;
        let hit: LineBall | null = null;
        let far = end;
        for (const ball of scene.balls) {
            if (!ball || gone.includes(ball)) {
                continue;
            }
            const to = minus(ball, at);
            const along = dot(to, d);
            const aside = Math.abs(to.x * d.y - to.y * d.x);
            const reach = ball.radius + radius;
            const touches = along - Math.sqrt(Math.max(0, reach ** 2 - aside ** 2));
            if (along > 0 && aside < reach && touches < far) {
                far = Math.max(0, touches);
                hit = ball;
            }
        }
        at = { x: at.x + d.x * far, y: at.y + d.y * far };
        way.push(at);
        if (hit || toMouth !== null || bounces >= cushions) {
            return { way, hit };
        }
        d = toX < toY ? { x: -d.x, y: d.y } : { x: d.x, y: -d.y };
    }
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
 * Where the cue ball goes once the bend after the contact is over: it keeps its way across the line of the centres (the
 * tangent), and its roll carries it on. 2/7 of the roll and 5/7 of the speed: the rule of the 30 degrees.
 *
 * @param d the way before the contact, n the line of the centres (both of the length 1)
 * @param forward the spin: 0 or more rolls at the contact, −0.5 slides (the tangent, a stop shot), −1 draws back
 */
function wayAfter(d: XY, n: XY, forward: number): XY {
    const roll = 2 / 7 * Math.min(1, 1 + 2 * forward);
    const full = dot(d, n);
    return { x: 5 / 7 * (d.x - full * n.x) + roll * d.x, y: 5 / 7 * (d.y - full * n.y) + roll * d.y };
}

/**
 * The lines of the cue ball sent at the point.
 *
 * @param forward the forward spin, −1 … 1
 */
export function tryLines(aimAt: XY, scene: LineScene, forward = 0): TryLines {
    const cue = scene.balls[scene.cue];
    if (!cue || distance(cue, aimAt) < 1e-6) {
        return { cue: [], ball: [], after: [] };
    }
    const { way, hit } = follow(cue, aimAt, TRY_CUSHIONS.cue, scene, [cue]);
    if (!hit) {
        return { cue: way, ball: [], after: [] };
    }
    const contact = way[way.length - 1];
    const none = { x: 0, y: 0 };
    const on = wayAfter(towards(none, minus(contact, way[way.length - 2]), 1), towards(none, minus(hit, contact), 1), forward);
    return {
        cue: way,
        ball: follow(hit, { x: 2 * hit.x - contact.x, y: 2 * hit.y - contact.y }, TRY_CUSHIONS.ball, scene, [cue, hit]).way,
        after: Math.hypot(on.x, on.y) < STOPPED ? [] : follow({ ...contact, radius: cue.radius }, { x: contact.x + on.x, y: contact.y + on.y }, TRY_CUSHIONS.after, scene, [cue, hit]).way,
    };
}
