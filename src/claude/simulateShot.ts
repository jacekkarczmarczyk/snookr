import { Point } from '../classes/Point';
import { SnookrBall } from '../classes/SnookrBall';
import { SnookrBallSet } from '../classes/SnookrBallSet';
import { cueLaunch } from '../classes/snookrCueLaunch';
import { FlatPhysics } from '../classes/snookrFlatPhysics';
import type { SnookrGame } from '../classes/SnookrGame';
import { ShotRecorder, getPushedBall, getTouchingBalls } from '../rules';
import type { FrameState, ShotCall, ShotOutcome } from '../rules';
import type { XY } from './types';

/** The most physics steps of one simulated shot (the balls always stop much sooner) */
const MAX_STEPS = 100000;

/** A point of the path of the cue ball every so many physics steps */
const PATH_STEP = 10;

export interface SimulatedShot {
    /** The direction from the cue ball (at cueBallAt when given) */
    aimAt: XY;
    /** 0 – 100: the part of the strongest shot */
    power: number;
    spin?: { forward: number; side: number };
    /** The cue ball in hand put there first */
    cueBallAt?: XY;
    /** The declaration of the shot (ids of the balls of the game) */
    call?: { ball?: number; pocket?: number; rails?: number[]; safety?: boolean; pushOut?: boolean };
    /** Give the path of the cue ball */
    path?: boolean;
}

/** A shot not simulated (SNKR-159): the cue ball goes straight into a ball the rules do not let it hit first */
export interface BlockedShot {
    blocked: true;
    /** The ball in the way */
    firstTouched: number;
}

export interface SimulationResult {
    /** The balls after the shot, before the rules put any back (ids as in the game) */
    balls: { id: number; x: number; y: number; potted: boolean }[];
    potted: number[];
    firstTouched: number | null;
    /** The outcome of the rules */
    points: [number, number];
    winner: number | null;
    /** The player at the table after the shot (the first choice), and whether with the cue ball in hand */
    nextPlayer: number | null;
    cueBallInHand: boolean;
    /** The rules ask the players (a foul, a push out, ...): what they tell */
    message: string | null;
    /** The points of the path of the cue ball (when asked) */
    cuePath?: XY[];
    steps: number;
}

/**
 * Plays the shot on copies of the balls with the physics and the rules of the game: the result is exactly what the
 * shot without the error of the player gives on the table (the physics has no randomness).
 */
export function simulateShot(game: SnookrGame, state: FrameState, scores: [number, number], shot: SimulatedShot): SimulationResult {
    const { copies, set, cueBall, shotData, cuePath, steps } = playShot(game, shot);
    const outcome: ShotOutcome<FrameState> = game.getRuleset().evaluate(state, shotData, { balls: set.map(ball => ball), cueBall, scores, random: Math.random });
    const id = (ball: unknown): number | null => {
        const index = copies.indexOf(ball as SnookrBall);
        return index >= 0 ? index : null;
    };
    return {
        balls: copies.map((ball, index) => ({ id: index, x: ball.getPosition().getX(), y: ball.getPosition().getY(), potted: ball.isPotted() })),
        potted: shotData.getBallsPotted().map(id).filter((each): each is number => each !== null),
        firstTouched: id(shotData.getFirstTouched()),
        points: [...outcome.points],
        winner: outcome.winner,
        nextPlayer: outcome.choices[0]?.state.player ?? null,
        cueBallInHand: outcome.choices[0]?.cueBallInHand ?? false,
        message: outcome.message?.kind ?? null,
        ...(shot.path ? { cuePath } : {}),
        steps,
    };
}

export interface PlayedShot {
    /** The copies of the balls after the shot (ids as in the game) */
    copies: SnookrBall[];
    set: SnookrBallSet;
    cueBall: SnookrBall;
    /** The shot as the rules read it */
    shotData: ShotRecorder<SnookrBall>;
    /** The points of the path of the cue ball (when asked) */
    cuePath: XY[];
    steps: number;
}

/**
 * The shot rolled on copies of the balls by the physics of the game (FlatPhysics, the whole shot at once: the same to
 * the bit as the game rolls it step by step), recorded for the rules.
 *
 * @param watch told the balls before the first step and after every one, with the number of the steps; false: the rest of
 *   the shot is not needed
 */
export function playShot(game: SnookrGame, shot: SimulatedShot, watch?: (flat: FlatPhysics, steps: number) => boolean): PlayedShot {
    const originals = game.getBallSet().map(ball => ball);
    const copies = originals.map(ball => {
        const copy = new SnookrBall(ball.getBallRadius(), ball.getBallType(), ball.getPosition(), ball.getBallNumber());
        if (ball.isPotted()) {
            copy.setPotted();
        }
        return copy;
    });
    const set = new SnookrBallSet(copies);
    const cueBall = copies[originals.indexOf(game.getCueBall())];
    if (shot.cueBallAt) {
        cueBall.setPotted(false).setPosition(Point.create(shot.cueBallAt.x, shot.cueBallAt.y));
    }
    const physics = game.getPhysics();
    const direction = cueBall.getPosition().createVectorTo(Point.create(shot.aimAt.x, shot.aimAt.y));
    const launch = cueLaunch(physics, direction.normalize(shot.power / 100 * physics.getSetting('maxShotPower')), shot.spin?.forward ?? 0, shot.spin?.side ?? 0);

    const touching = getTouchingBalls(cueBall, set);
    const shotData = new ShotRecorder(touching, getPushedBall(cueBall, touching, launch.shot));
    shotData.setCall(shot.call ? copyCall(shot.call, copies) : null);
    const tracked = set.unpotted();
    shotData.getLog().track(tracked);
    cueBall.setSpeed(launch.speed);
    cueBall.setRollSpeed(launch.rollSpeed);
    cueBall.setSideSpin(launch.sideSpin);

    const flat = new FlatPhysics(physics, copies);
    const cue = copies.indexOf(cueBall);
    const cuePath: XY[] = shot.path ? [xy(cueBall.getPosition())] : [];
    let steps = 0;
    let goes = watch?.(flat, steps) ?? true;
    while (goes && !flat.allStopped() && steps < MAX_STEPS) {
        flat.step(1);
        flat.track();
        steps++;
        goes = watch?.(flat, steps) ?? true;
        if (shot.path && steps % PATH_STEP === 0 && !flat.potted[cue]) {
            cuePath.push({ x: flat.x[cue], y: flat.y[cue] });
        }
    }
    if (shot.path && !flat.potted[cue]) {
        cuePath.push({ x: flat.x[cue], y: flat.y[cue] });
    }

    // the whole shot as one step for the recorder: the events, the first ball touched, the balls potted
    shotData.update(flat.frameData(copies));
    trackReach(flat, copies, tracked, shotData);
    flat.writeTo(copies);
    return { copies, set, cueBall, shotData, cuePath, steps };
}

/**
 * The reach of the balls of the flat run into the log of the shot.
 */
function trackReach(flat: FlatPhysics, copies: SnookrBall[], tracked: SnookrBallSet, shotData: ShotRecorder<SnookrBall>): void {
    // the log keeps the extremes of the positions it is given: the reach of every ball as its two corners
    const reach = flat.reach;
    const corner = (dx: number, dy: number) => {
        tracked.forEach(ball => {
            const i = copies.indexOf(ball);
            ball.setPosition(Point.create(reach[4 * i + dx], reach[4 * i + 2 + dy]));
        });
        shotData.getLog().track(tracked);
    };
    corner(0, 0);
    corner(1, 1);
}

function copyCall(call: NonNullable<SimulatedShot['call']>, copies: SnookrBall[]): ShotCall<SnookrBall> {
    return {
        ball: call.ball === undefined ? undefined : copies[call.ball],
        pocket: call.pocket,
        rails: call.rails,
        safety: call.safety,
        pushOut: call.pushOut,
    };
}

function xy(point: Point): XY {
    return { x: point.getX(), y: point.getY() };
}
