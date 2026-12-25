import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import { cueLaunch } from '../physics/cueLaunch';
import { FLAT_BALLS, FLAT_CUSHION, FLAT_EVENT_SIZE, FLAT_POT, FlatPhysics } from '../physics/flatPhysics';
import { gaussian } from '../players/levels';
import { nearCutTurn } from '../../scripts/claudeNearCut.mjs';
import type { ApiExecutedShot, XY } from '../api/types';

/** The most physics steps looked at */
const MAX_STEPS = 100000;

/** The turns of the aim (degrees) the effect of the aim is measured with: the next one when the ball is lost */
const PROBES = [0.005, -0.005, 0.001, -0.001];

/** The aim is never turned by more (degrees) */
const MAX_TURN = 20;

/**
 * How much harder the angle off the second cushion (and the next ones) is to judge than off the first (SNKR-143): what the
 * ball does after the first one is already a guess. Measured on the same shots: the kicks of the pro off two cushions
 * 15 → 11 %, its banks off two 49 → 38 %
 */
export const LATER_CUSHIONS = 4;

/** The way of a ball off cushions that decides the shot: from where, where it touched the cushions, where it ended */
interface CushionWay {
    ball: number;
    start: XY;
    cushions: XY[];
    end: XY;
}

/**
 * The error of the eye (SNKR-139): a player judges the angle a ball leaves a cushion at a little wrong, so the shot is
 * aimed a little wrong. The shot asked comes from the formulas of the physics, so the error is put in here: every
 * cushion on the way that decides the shot (of the cue ball to the first ball: a kick; of the potted ball: a bank) is
 * misjudged by its own error, the ball would miss the end of the way by the error times the way left, and the aim is
 * turned by as much as gives this miss. The more askew the ball comes, the harder to judge: straight into the cushion
 * there is no error (it grows with the angle; measured on 300 tables: one number fits all the banks and kicks of a
 * player so, not with the same error at every angle). So a long bank suffers more than a short one, two cushions much
 * more than one (LATER_CUSHIONS), and straight shots not at all. The physics of the table is never touched.
 *
 * @param sigma of the angle off a cushion (degrees) for a ball that comes at 45°
 * @returns the degrees the aim is off, 0 for a shot without a cushion that decides
 */
export function eyeError(game: Game, shot: ApiExecutedShot, sigma: number, random: () => number): number {
    if (!sigma) {
        return 0;
    }
    const way = cushionWay(game, shot, 0);
    if (!way) {
        return 0;
    }
    const points = [way.start, ...way.cushions, way.end];
    let left = 0;
    let miss = 0;
    for (let i = points.length - 2; i > 0; i--) {
        left += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
        // in and out make about the same angle with the cushion: half of the one between them, against 45°
        const askew = angleAt(points[i - 1], points[i], points[i + 1]) / 2 / (Math.PI / 4);
        miss += gaussian(random) * sigma * (i > 1 ? LATER_CUSHIONS : 1) * askew * Math.PI / 180 * left;
    }
    for (const probe of PROBES) {
        const turned = cushionWay(game, shot, probe);
        if (turned?.ball !== way.ball || turned.cushions.length !== way.cushions.length) {
            continue;
        }
        // how far beside the end the ball passes for a degree of the aim
        const from = turned.cushions.at(-1)!;
        const dx = turned.end.x - from.x;
        const dy = turned.end.y - from.y;
        const aside = ((way.end.x - from.x) * dy - (way.end.y - from.y) * dx) / Math.hypot(dx, dy) / probe;
        const turn = miss / aside;
        if (Number.isFinite(turn)) {
            return Math.max(-MAX_TURN, Math.min(MAX_TURN, turn));
        }
    }
    return 0;
}

/**
 * The error of the eye at a cut with the cue ball very near the ball (SNKR-146): the degrees the aim is off, 0 (without a
 * throw of the dice) for any other shot.
 */
export function nearCutErrorOf(game: Game, shot: ApiExecutedShot, sigma: number, random: () => number): number {
    const cue = game.getCueBall();
    const xy = (ball: TableBall): XY => ({ x: ball.getPosition().getX(), y: ball.getPosition().getY() });
    const at = xy(cue);
    const others = game.getBallSet().map(ball => ball).filter(ball => ball !== cue && !ball.isPotted()).map(xy);
    return nearCutTurn(at, { x: shot.aimAt.x - at.x, y: shot.aimAt.y - at.y }, cue.getBallRadius(), others, () => gaussian(random) * sigma);
}

/** The angle at b between the ways to a and to c (0 … π) */
function angleAt(a: XY, b: XY, c: XY): number {
    const [ax, ay, cx, cy] = [a.x - b.x, a.y - b.y, c.x - b.x, c.y - b.y];
    return Math.abs(Math.atan2(ax * cy - ay * cx, ax * cx + ay * cy));
}

/**
 * The shot turned around the cue ball by the degrees.
 */
export function turnShot(cueBall: XY, shot: ApiExecutedShot, degrees: number): ApiExecutedShot {
    const angle = degrees * Math.PI / 180;
    const dx = shot.aimAt.x - cueBall.x;
    const dy = shot.aimAt.y - cueBall.y;
    return { ...shot, aimAt: { x: cueBall.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: cueBall.y + dx * Math.sin(angle) + dy * Math.cos(angle) } };
}

/**
 * Rolls the shot on copies of the balls till the ball off cushions gets where it should: the cue ball to the first ball
 * it touches, else a ball to its pocket. null: no such ball.
 */
function cushionWay(game: Game, asked: ApiExecutedShot, degrees: number): CushionWay | null {
    const originals = game.getBallSet().map(ball => ball);
    const copies = originals.map(ball => {
        const copy = new TableBall(ball.getBallRadius(), ball.getBallType(), ball.getPosition(), ball.getBallNumber());
        if (ball.isPotted()) {
            copy.setPotted();
        }
        return copy;
    });
    const starts = copies.map(ball => ({ x: ball.getPosition().getX(), y: ball.getPosition().getY() }));
    const cue = originals.indexOf(game.getCueBall());
    const cueBall = copies[cue];
    const position = cueBall.getPosition();
    const shot = turnShot({ x: position.getX(), y: position.getY() }, asked, degrees);
    const physics = game.getPhysics();
    const launch = cueLaunch(physics, position.createVectorTo(Point.create(shot.aimAt.x, shot.aimAt.y)).normalize(shot.power / 100 * physics.getSetting('maxShotPower')), shot.spin.forward, shot.spin.side);
    cueBall.setSpeed(launch.speed);
    cueBall.setRollSpeed(launch.rollSpeed);
    cueBall.setSideSpin(launch.sideSpin);

    const flat = new FlatPhysics(physics, copies);
    const { events } = flat;
    const cushions = copies.map((): XY[] => []);
    let touched = false;
    let read = 0;
    for (let steps = 0; steps < MAX_STEPS && !flat.allStopped(); steps++) {
        flat.step(1);
        for (; read < events.length; read += FLAT_EVENT_SIZE) {
            const [kind, ball, other, x1, y1, x2, y2] = events.slice(read, read + FLAT_EVENT_SIZE);
            if (kind === FLAT_CUSHION) {
                cushions[ball].push({ x: x1, y: y1 });
            } else if (kind === FLAT_BALLS && !touched && (ball === cue || other === cue)) {
                touched = true;
                if (cushions[cue].length) {
                    return { ball: cue, start: starts[cue], cushions: cushions[cue], end: ball === cue ? { x: x1, y: y1 } : { x: x2, y: y2 } };
                }
            } else if (kind === FLAT_POT) {
                if (ball === cue && !touched) {
                    return null;
                }
                if (ball !== cue && cushions[ball].length) {
                    // a potted ball stays where it fell in
                    return { ball, start: starts[ball], cushions: cushions[ball], end: { x: flat.x[ball], y: flat.y[ball] } };
                }
            }
        }
    }
    return null;
}
