import type { XY } from '../api/types';
import { LineArc } from '../math/LineArc';
import { Point } from '../math/Point';
import { FLAT_BALLS, FLAT_CUSHION, FLAT_EVENT_SIZE, FLAT_POT } from '../physics/flatPhysics';
import type { FlatPhysics } from '../physics/flatPhysics';
import { TableBall } from '../physics/TableBall';
import type { BallType } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { Game } from '../table/Game';
import { getTableShape, setTableShape } from '../table/tableShape';
import type { TableShape } from '../table/tableShape';
import { playShot } from './simulateShot';

/*
 * The search for a shot that does what is asked for (SNKR-237), by rolling many of them: all the directions roughly, then
 * finer around those that came near. Without the page: it runs in the workers (claude/searchWorker.ts).
 */

/** The table with its balls as plain data */
export interface TableCopy {
    shape: TableShape;
    maxShotPower: number;
    balls: { type: BallType; number: number | null; radius: number; x: number; y: number; potted: boolean }[];
}

/** What the shot is to do; the balls by their ids, what is left out does not matter */
export interface ShotGoal {
    /** The ball to be potted, and in which pocket */
    ball?: number;
    pocket?: number;
    /** The balls hit before that, by any ball */
    through?: number[];
    /** The ball the cue ball hits first */
    first?: number;
    /** So many cushions of the cue ball before it hits a ball */
    kick?: number;
    /** So many cushions of the ball before it goes in */
    bank?: number;
    /** The ball hits this one after a cushion, before it goes in (a rail kiss); may be the cue ball */
    kiss?: number;
    /** The balls that go in too; alone: no other ones do */
    also?: number[];
    alone?: boolean;
    /** After the shot: two balls at least so far from each other, a ball within a circle (table units) */
    apart?: { ball: number; from: number; distance: number }[];
    near?: (XY & { ball: number; within: number })[];
    minPower?: number;
    maxPower?: number;
    spin?: { forward: number; side: number };
}

/** The shots of one power and spin: a part of the search */
export interface SearchPart {
    power: number;
    spin: { forward: number; side: number };
}

export interface TriedShot extends SearchPart {
    aimAt: XY;
}

export interface FoundShot extends TriedShot {
    ball: number;
    /** 0 – 1: how much of a small error of the hand it forgives */
    ease: number;
    /** The better the shot, the more: easy, simple, not too hard, nothing else potted */
    score: number;
}

/** The directions tried first (degrees): all of them, or closer where only those straight to the balls are tried, about so many */
const STEP = 0.5;
const DIRECT_STEP = 0.05;
const DIRECT_SHOTS = 300;
/** How many times finer around the best ones, how many of them each time, till the step is this small */
const FINER = 4;
const BEST = [40, 30, 20];
const LAST_STEP = 0.01;
/** Directions of the shots that do it, closer than this: the same way to play it */
const SAME_WAY = 0.15;
/** So many ways of one part are looked at closer */
const WAYS = 5;
/** The errors of the hand the ease is measured with, to both sides: the direction (degrees), the power (a part of it), the spin */
const DIRECTION_ERRORS = [0.03, 0.06, 0.1, 0.15, 0.2, 0.3, 0.45, 0.7];
const POWER_ERRORS = [0.04, 0.08, 0.15];
const SPIN_ERROR = 0.1;
/** So many times the error of the direction with every cushion before the first ball: nobody knows its rebound exactly */
const KICK_ERROR = 3;
/** Far enough for a direction to be given by a point (table units) */
const AIM_DISTANCE = 30;
/** The powers and the spins (forward) tried, the likely ones first */
const POWERS = [45, 30, 65, 20, 85];
const SPINS = [0, 0.4, -0.4];
/** The power that is easy to play */
const EASY_POWER = 40;
/** The miss (table units) of a shot that does not come to it: another ball, another way */
const NO_WAY = 2000;
const NOT_HIT = 1000;
/** Shots shown while it goes on: so many of a part, at least so far from each other (degrees) */
const SHOWN = 3;
const SHOWN_APART = 3;
/** A cushion before the first ball makes the shot this much worse, one of the ball potted this much */
const KICK_COST = 0.3;
const BANK_COST = 0.1;
/** Behind the line of the cushions by more than this there are only the jaws (hitAt of shotCourse.ts) */
const BEHIND = 0.15;

export function copyTable(game: Game): TableCopy {
    return {
        shape: getTableShape(game),
        maxShotPower: game.getPhysics().getSetting('maxShotPower'),
        balls: game.getBallSet().map(ball => ({
            type: ball.getBallType(), number: ball.getBallNumber(), radius: ball.getBallRadius(), x: ball.getPosition().getX(), y: ball.getPosition().getY(), potted: ball.isPotted(),
        })),
    };
}

/** The balls roll on it exactly as on the table copied */
export function tableOf({ shape, maxShotPower, balls }: TableCopy): Game {
    const game = new Game();
    game.setPhysicsSettings({ maxShotPower, cushionNose: shape.cushionNose });
    game.setBallSet(new TableBallSet(balls.map(({ type, number, radius, x, y, potted }) => {
        const ball = new TableBall(radius, type, Point.create(x, y), number);
        return potted ? ball.setPotted() : ball;
    })));
    setTableShape(game, shape);
    return game;
}

/** What is to be searched, the likely parts first */
export function searchParts({ minPower = 0, maxPower = 100, spin }: ShotGoal): SearchPart[] {
    const usual = POWERS.filter(power => power >= minPower && power <= maxPower);
    const powers = usual.length ? usual : [(Math.max(1, minPower) + Math.min(100, maxPower)) / 2];
    const spins = spin ? [spin] : SPINS.map(forward => ({ forward, side: 0 }));
    return powers.flatMap((power, i) => spins.map((each, j) => ({ part: { power, spin: each }, order: i + 1.5 * j })))
        .sort((one, other) => one.order - other.order).map(({ part }) => part);
}

/** What the shot does as it goes on: counted from the events */
class Course {
    private seen = 0;
    /** The first ball hit by the cue ball, and the cushions before that */
    first = -1;
    kick = 0;
    readonly hit = new Set<number>();
    /** The cushions of every ball */
    readonly cushions: number[];
    /** The balls every ball has hit after a cushion of its own */
    readonly kissed: Set<number>[];
    readonly pots: { ball: number; pocket: number; bank: number; hit: Set<number> }[] = [];

    constructor(private readonly game: Game, private readonly cue: number, private readonly radii: readonly number[]) {
        this.cushions = radii.map(() => 0);
        this.kissed = radii.map(() => new Set());
    }

    read({ events }: FlatPhysics): void {
        for (; this.seen < events.length; this.seen += FLAT_EVENT_SIZE) {
            const [kind, ball, other, x, y] = events.slice(this.seen, this.seen + 5);
            if (kind === FLAT_BALLS) {
                if (this.first < 0 && (ball === this.cue || other === this.cue)) {
                    this.first = ball === this.cue ? other : ball;
                }
                this.hit.add(ball).add(other);
                for (const [one, two] of [[ball, other], [other, ball]]) {
                    if (this.cushions[one]) {
                        this.kissed[one].add(two);
                    }
                }
            } else if (kind === FLAT_POT) {
                this.pots.push({ ball, pocket: other, bank: this.cushions[ball], hit: new Set(this.hit) });
            } else if (kind === FLAT_CUSHION && !this.isJaw(other, x, y, this.radii[ball])) {
                this.cushions[ball]++;
                if (ball === this.cue && this.first < 0) {
                    this.kick++;
                }
            }
        }
    }

    private isJaw(element: number, x: number, y: number, radius: number): boolean {
        const { x0, x1, y0, y1 } = this.game.getTable().getPlayingSurface();
        return this.game.getTableBoundary().getBoundaryElements()[element] instanceof LineArc
            || Math.min(x - x0, x1 - x, y - y0, y1 - y) < radius - BEHIND;
    }
}

/** The search of one part: the shots that do what is asked for, and some of the tries to be shown */
export function searchPart(game: Game, goal: ShotGoal, part: SearchPart): { found: FoundShot[]; tries: TriedShot[] } {
    const balls = game.getBallSet().map(ball => ball);
    const cue = balls.indexOf(game.getCueBall());
    const radii = balls.map(ball => ball.getBallRadius());
    const pots = game.getTablePots().getPots().map(pot => ({ x: pot.getCenter().getX(), y: pot.getCenter().getY(), radius: pot.getRadius() }));
    const start = { x: game.getCueBall().getPosition().getX(), y: game.getCueBall().getPosition().getY() };
    const through = goal.through ?? [];
    const wanted = goal.ball === undefined ? balls.flatMap((ball, id) => id === cue || ball.isPotted() ? [] : [id]) : [goal.ball];
    const pockets = goal.pocket === undefined ? pots.map((_, id) => id) : [goal.pocket];
    const shotAt = (angle: number, power = part.power, spin = part.spin): TriedShot => ({
        aimAt: { x: start.x + AIM_DISTANCE * Math.cos(angle * Math.PI / 180), y: start.y + AIM_DISTANCE * Math.sin(angle * Math.PI / 180) }, power, spin,
    });
    /** The ball went in the way asked for */
    const isDone = (course: Course, { ball, pocket, bank, hit }: Course['pots'][number]): boolean => wanted.includes(ball) && pockets.includes(pocket)
        && (goal.bank === undefined || bank === goal.bank) && (goal.kiss === undefined || course.kissed[ball].has(goal.kiss)) && through.every(id => hit.has(id));

    /** How far from the pocket the ball goes past, on the way asked for; 0: it goes in */
    const missOf = (angle: number): number => {
        const course = new Course(game, cue, radii);
        let miss = NO_WAY;
        playShot(game, shotAt(angle), flat => {
            course.read(flat);
            if (course.first < 0) {
                if (goal.kick !== undefined && course.kick > goal.kick) {
                    return false;
                }
                // the way to the ball: how near the cue ball comes
                const near = Math.min(...(goal.first === undefined ? wanted : [goal.first]).map(id => Math.hypot(flat.x[id] - flat.x[cue], flat.y[id] - flat.y[cue])));
                miss = Math.min(miss, NOT_HIT + near);
                return !flat.potted[cue];
            }
            if (goal.first !== undefined && course.first !== goal.first || goal.kick !== undefined && course.kick !== goal.kick) {
                miss = NO_WAY;
                return false;
            }
            if (course.pots.some(pot => isDone(course, pot))) {
                miss = 0;
                return false;
            }
            if (through.every(id => course.hit.has(id))) {
                for (const ball of wanted) {
                    if (!flat.potted[ball] && course.hit.has(ball) && (goal.kiss === undefined || course.kissed[ball].has(goal.kiss)) && (goal.bank === undefined || course.cushions[ball] === goal.bank)) {
                        for (const pocket of pockets) {
                            const { x, y, radius } = pots[pocket];
                            miss = Math.min(miss, Math.max(0.01, Math.hypot(flat.x[ball] - x, flat.y[ball] - y) - radius));
                        }
                    }
                }
            }
            return goal.ball === undefined || !flat.potted[goal.ball];
        });
        return miss;
    };

    /** The whole shot: the ball potted, with how many other ones; null: it does not do what is asked for */
    const whole = (shot: TriedShot): { ball: number; others: number; kick: number; bank: number } | null => {
        const course = new Course(game, cue, radii);
        const { copies } = playShot(game, shot, flat => {
            course.read(flat);
            return true;
        });
        const at = copies.map(ball => ball.getPosition());
        const also = goal.also ?? [];
        const done = course.pots.find(pot => !also.includes(pot.ball) && isDone(course, pot));
        const others = course.pots.filter(({ ball }) => ball !== done?.ball && !also.includes(ball)).length;
        const isAll = done && !copies[cue].isPotted()
            && (goal.first === undefined || course.first === goal.first) && (goal.kick === undefined || course.kick === goal.kick)
            && also.every(id => copies[id].isPotted()) && !(goal.alone && others)
            && (goal.apart ?? []).every(({ ball, from, distance }) => copies[ball].isPotted() || copies[from].isPotted() || at[ball].getDistance(at[from]) >= distance)
            && (goal.near ?? []).every(({ ball, x, y, within }) => !copies[ball].isPotted() && at[ball].getDistance(Point.create(x, y)) <= within);
        return isAll ? { ball: done.ball, others, kick: course.kick, bank: done.bank } : null;
    };

    /** Straight to the balls when no kick may be played, else all around */
    const directions = (part: number): { angles: number[]; step: number } => {
        if (goal.kick !== 0) {
            return { angles: Array.from({ length: Math.round(360 / STEP) }, (_, i) => (i + part) * STEP), step: STEP };
        }
        const ways = (goal.first === undefined ? balls.flatMap((ball, id) => id === cue || ball.isPotted() ? [] : [id]) : [goal.first]).map(id => {
            const [dx, dy] = [balls[id].getPosition().getX() - start.x, balls[id].getPosition().getY() - start.y];
            return { middle: Math.atan2(dy, dx) * 180 / Math.PI, half: Math.asin(Math.min(1, (radii[id] + radii[cue]) / Math.hypot(dx, dy))) * 180 / Math.PI };
        });
        const step = Math.min(STEP, Math.max(DIRECT_STEP, ways.reduce((sum, { half }) => sum + 2 * half, 0) / DIRECT_SHOTS));
        // on one grid: the balls behind each other are not tried twice
        const grid = new Set(ways.flatMap(({ middle, half }) => {
            const from = Math.ceil((middle - half) / step);
            return Array.from({ length: Math.max(0, Math.floor((middle + half) / step) - from + 1) }, (_, i) => (from + i + 2 * Math.round(180 / step)) % Math.round(360 / step));
        }));
        return { angles: [...grid].sort((one, other) => one - other).map(i => (i + part) * step), step };
    };

    // every part looks in other directions, by a part of the step
    const shift = ((part.power * 7 + (part.spin.forward + part.spin.side) * 50) % 10) / 10;
    const { angles, step: firstStep } = directions(shift);
    let samples = angles.map(angle => ({ angle, miss: missOf(angle) }));
    let step = firstStep;
    for (const count of BEST) {
        if (step <= LAST_STEP) {
            break;
        }
        const lowest = samples.filter(({ miss }, i) => miss < NO_WAY && miss <= (samples[i - 1] ?? samples.at(-1)!).miss && miss <= (samples[i + 1] ?? samples[0]).miss)
            .sort((one, other) => one.miss - other.miss).slice(0, count);
        step /= FINER;
        const known = new Set(samples.map(({ angle }) => angle.toFixed(4)));
        const more = lowest.flatMap(({ angle }) => [-2, -1, 1, 2].map(turn => angle + turn * step)).filter(angle => !known.has(angle.toFixed(4)) && known.add(angle.toFixed(4)));
        samples = [...samples, ...more.map(angle => ({ angle, miss: missOf(angle) }))].sort((one, other) => one.angle - other.angle);
    }

    const ways: number[][] = [];
    for (const { angle, miss } of samples) {
        if (miss === 0 && whole(shotAt(angle))) {
            if (angle - (ways.at(-1)?.at(-1) ?? -Infinity) <= SAME_WAY) {
                ways.at(-1)!.push(angle);
            } else {
                ways.push([angle]);
            }
        }
    }
    const width = (way: number[]): number => way.at(-1)! - way[0];
    const found = ways.sort((one, other) => width(other) - width(one)).slice(0, WAYS).map((way): FoundShot => {
        const middle = (way[0] + way.at(-1)!) / 2;
        const angle = way.reduce((best, each) => Math.abs(each - middle) < Math.abs(best - middle) ? each : best);
        const shot = shotAt(angle);
        const { ball, others, kick, bank } = whole(shot)!;
        const errors = [
            ...DIRECTION_ERRORS.map(error => error * KICK_ERROR ** kick).flatMap(error =>[shotAt(angle - error), shotAt(angle + error)]),
            ...POWER_ERRORS.flatMap(error => [1 - error, 1 + error]).map(times => shotAt(angle, Math.min(100, part.power * times))),
            ...[-SPIN_ERROR, SPIN_ERROR].flatMap(error => [
                shotAt(angle, part.power, { ...part.spin, forward: part.spin.forward + error }), shotAt(angle, part.power, { ...part.spin, side: part.spin.side + error }),
            ]),
        ];
        const ease = errors.filter(each => whole(each)?.ball === ball).length / errors.length;
        const score = ease - KICK_COST * kick - BANK_COST * bank - 0.001 * Math.abs(part.power - EASY_POWER) - 0.05 * Math.hypot(part.spin.forward, part.spin.side) - 0.4 * others;
        return { ...shot, ball, ease, score };
    });

    const tries: number[] = [];
    for (const { angle } of samples.filter(({ miss }) => miss < NOT_HIT).sort((one, other) => one.miss - other.miss)) {
        if (tries.length < SHOWN && tries.every(each => Math.abs((angle - each + 540) % 360 - 180) >= SHOWN_APART)) {
            tries.push(angle);
        }
    }
    return { found, tries: tries.map(angle => shotAt(angle)) };
}

/** The best shots first; of those that go the same way only the best */
export function bestShots(found: readonly FoundShot[], cueBall: XY, count: number): FoundShot[] {
    const direction = ({ aimAt }: FoundShot): number => Math.atan2(aimAt.y - cueBall.y, aimAt.x - cueBall.x) * 180 / Math.PI;
    const best: FoundShot[] = [];
    for (const shot of [...found].sort((one, other) => other.score - one.score)) {
        if (!best.some(other => other.ball === shot.ball && Math.abs((direction(shot) - direction(other) + 540) % 360 - 180) < 1)) {
            best.push(shot);
        }
    }
    return best.slice(0, count);
}
