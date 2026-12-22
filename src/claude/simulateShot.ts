import { Point } from '../classes/Point';
import { SnookrBall } from '../classes/SnookrBall';
import { SnookrBallSet } from '../classes/SnookrBallSet';
import { cueLaunch } from '../classes/snookrCueLaunch';
import type { SnookrGame } from '../classes/SnookrGame';
import { BallSet, ShotRecorder, getPushedBall, getTouchingBalls } from '../rules';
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
    shotData.getLog().track(set.unpotted());
    cueBall.setSpeed(launch.speed);
    cueBall.setForwardSpin(launch.forwardSpin);
    cueBall.setSideSpin(launch.sideSpin);

    const cuePath: XY[] = shot.path ? [xy(cueBall.getPosition())] : [];
    let steps = 0;
    while (!set.allStopped() && steps < MAX_STEPS) {
        shotData.update(physics.recalculatePositions(set, 1), set.unpotted());
        steps++;
        if (shot.path && steps % PATH_STEP === 0 && !cueBall.isPotted()) {
            cuePath.push(xy(cueBall.getPosition()));
        }
    }
    if (shot.path && !cueBall.isPotted()) {
        cuePath.push(xy(cueBall.getPosition()));
    }

    const outcome: ShotOutcome<FrameState> = game.getRuleset().evaluate(state, shotData, { balls: BallSet.from(set), cueBall, scores, random: Math.random });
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
