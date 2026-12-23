import { describe, expect, it } from 'vitest';
import pool from '../../public/games/pool.json';
import regular from '../../public/games/regular.json';
import golden from './snookrFlatPhysics.golden.json';
import { playShot } from '../claude/simulateShot';
import type { PlayedShot, SimulatedShot } from '../claude/simulateShot';
import type { XY } from '../claude/types';
import { getPushedBall, getTouchingBalls, ShotRecorder } from '../rules';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { cueLaunch } from './snookrCueLaunch';
import { SnookrGame } from './SnookrGame';
import type { SnookrGameConfig } from './SnookrGameLoader';
import { createPoolTable, EIGHT_BALL_RACK, poolBalls } from './snookrPoolTable';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePot } from './SnookrTablePot';

/** The game of the configuration, as SnookrGameLoader makes it (without the resources) */
function gameOf(json: SnookrGameConfig): SnookrGame {
    const game = new SnookrGame();
    game.setPhysicsSettings(json.physicsSettings);
    game.setTableSize(json.tableSize.width, json.tableSize.length);
    game.setTableBoundaryPoints(json.tableBoundaryPoints.map(point => new SnookrTableBoundaryPoint(point.position.x, point.position.y, point.d)));
    game.setTablePots(json.tablePots.map(pot => new SnookrTablePot(pot.center.x, pot.center.y, pot.radius)));
    game.setBallSet(new SnookrBallSet(json.balls.map(ball => new SnookrBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y), ball.number ?? null))));
    return game;
}

function snooker(): SnookrGame {
    return gameOf(regular as SnookrGameConfig);
}

function eightBall(): SnookrGame {
    const table = createPoolTable('9');
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    return gameOf({
        ...(pool as SnookrGameConfig),
        tableSize: { width: table.width, length: table.length },
        tableBoundaryPoints: table.boundaryPoints,
        tablePots: table.pots,
        balls: poolBalls(table, EIGHT_BALL_RACK, random),
    });
}

/**
 * The shot rolled step by step as the game rolls it on the table (SnookrPhysics.recalculatePositions), with the
 * power of the hits of the balls of every step (the sound).
 */
function playStepByStep(game: SnookrGame, shot: SimulatedShot): PlayedShot & { hits: number[] } {
    const copies = game.getBallSet().map(ball => {
        const copy = new SnookrBall(ball.getBallRadius(), ball.getBallType(), ball.getPosition(), ball.getBallNumber());
        if (ball.isPotted()) {
            copy.setPotted();
        }
        return copy;
    });
    const set = new SnookrBallSet(copies);
    const cueBall = copies[game.getBallSet().map(ball => ball).indexOf(game.getCueBall())];
    if (shot.cueBallAt) {
        cueBall.setPotted(false).setPosition(Point.create(shot.cueBallAt.x, shot.cueBallAt.y));
    }
    const physics = game.getPhysics();
    const direction = cueBall.getPosition().createVectorTo(Point.create(shot.aimAt.x, shot.aimAt.y));
    const launch = cueLaunch(physics, direction.normalize(shot.power / 100 * physics.getSetting('maxShotPower')), shot.spin?.forward ?? 0, shot.spin?.side ?? 0);
    const touching = getTouchingBalls(cueBall, set);
    const shotData = new ShotRecorder(touching, getPushedBall(cueBall, touching, launch.shot));
    shotData.getLog().track(set.unpotted());
    cueBall.setSpeed(launch.speed);
    cueBall.setForwardSpin(launch.forwardSpin);
    cueBall.setSideSpin(launch.sideSpin);

    const at = (): XY => ({ x: cueBall.getPosition().getX(), y: cueBall.getPosition().getY() });
    const cuePath: XY[] = shot.path ? [at()] : [];
    const hits: number[] = [];
    let steps = 0;
    while (!set.allStopped() && steps < 100000) {
        const frame = physics.recalculatePositions(set, 1);
        shotData.update(frame, set.unpotted());
        if (frame.getBallHitsBallPower()) {
            hits.push(steps, frame.getBallHitsBallPower());
        }
        steps++;
        if (shot.path && steps % 10 === 0 && !cueBall.isPotted()) {
            cuePath.push(at());
        }
    }
    if (shot.path && !cueBall.isPotted()) {
        cuePath.push(at());
    }
    return { copies, set, cueBall, shotData, cuePath, steps, hits };
}

/**
 * A short mark of the whole shot (the summary and the hits, every number as it is, -0 too): FNV-1a of 64 bits as
 * two halves.
 */
function fingerprint(played: ReturnType<typeof playStepByStep>): string {
    const text = JSON.stringify({ ...summary(played), hits: played.hits }, (_, value) => Object.is(value, -0) ? '-0' : value);
    let low = 0x811c9dc5;
    let high = 0xcbf29ce4;
    for (let i = 0; i < text.length; i++) {
        low = Math.imul(low ^ text.charCodeAt(i), 0x01000193) >>> 0;
        high = Math.imul(high ^ text.charCodeAt(i) ^ (low >>> 24), 0x01000193) >>> 0;
    }
    return `${played.steps}:${high.toString(16).padStart(8, '0')}${low.toString(16).padStart(8, '0')}`;
}

/** Everything the rules and the result read of the played shot, the numbers as they are */
function summary({ copies, shotData, cuePath, steps }: PlayedShot) {
    const id = (ball: SnookrBall | null) => ball ? copies.indexOf(ball) : null;
    const xy = (point: { getX(): number; getY(): number } | null) => point && [point.getX(), point.getY()];
    const log = shotData.getLog();
    return {
        steps,
        cuePath,
        balls: copies.map(ball => [ball.getPosition().getX(), ball.getPosition().getY(), ball.isPotted()]),
        firstTouched: id(shotData.getFirstTouched()),
        potted: shotData.getBallsPotted().map(id),
        events: log.getEvents().map(event => event.type === 'pot'
            ? [event.type, id(event.ball), event.pot]
            : event.type === 'cushion'
                ? [event.type, id(event.ball), event.element, xy(event.position)]
                : [event.type, id(event.ball1), id(event.ball2), xy(event.position1), xy(event.position2)]),
        reach: copies.map(ball => log.getReach(ball)),
        start: copies.map(ball => xy(log.getStart(ball))),
    };
}

/** Random shots one after another, from the opening; the cue ball potted is put back where it began */
function* shots(game: SnookrGame, count: number, seed: number): Generator<SimulatedShot> {
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const balls = game.getBallSet().map(ball => ball);
    const opening = balls.map(ball => ball.getPosition());
    for (let k = 0; k < count; k++) {
        const cue = game.getCueBall().getPosition();
        const targets = balls.filter(ball => !ball.isPotted() && ball !== game.getCueBall());
        const target = targets[Math.floor(random() * targets.length)];
        const angle = random() * 2 * Math.PI;
        const aimAt = k % 2 === 0
            ? { x: target.getPosition().getX() + (random() - 0.5) * 3, y: target.getPosition().getY() + (random() - 0.5) * 3 }
            : { x: cue.getX() + 20 * Math.cos(angle), y: cue.getY() + 20 * Math.sin(angle) };
        const shot = { aimAt, power: 5 + random() * 95, spin: { forward: (random() * 2 - 1) * 0.7, side: (random() * 2 - 1) * 0.7 }, path: k % 3 === 0 };
        yield shot;

        // the next shot from where the balls stopped
        const played = playStepByStep(game, shot);
        balls.forEach((ball, i) => ball.setPosition(played.copies[i].getPosition()).setPotted(played.copies[i].isPotted()));
        if (game.getCueBall().isPotted()) {
            game.getCueBall().setPotted(false).setPosition(opening[balls.indexOf(game.getCueBall())]);
        }
        if (targets.length < 4 || k % 15 === 14) {
            balls.forEach((ball, i) => ball.setPotted(false).setPosition(opening[i]));
        }
    }
}

describe('the physics on flat arrays', () => {
    it.each([
        { name: 'snooker' as const, game: snooker, seed: 20261223 },
        { name: '8-ball' as const, game: eightBall, seed: 117 },
    ])('rolls random shots on the table of $name as before, the same step by step (the game) and at once (the simulation)', ({ name, game: create, seed }) => {
        const game = create();
        const kinds = { pot: 0, cushion: 0, balls: 0 };
        const marks: string[] = [];
        let count = 0;
        for (const shot of shots(game, 120, seed)) {
            const stepByStep = playStepByStep(game, shot);
            const reference = summary(stepByStep);
            expect(summary(playShot(game, shot)), `shot ${count}: ${JSON.stringify(shot)}`).toEqual(reference);
            marks.push(fingerprint(stepByStep));
            reference.events.forEach(([type]) => kinds[type as keyof typeof kinds]++);
            count++;
        }
        // every number of every shot as the physics gave them when the file was made (last: the sliding and rolling,
        // SNKR-27); a change of the physics meant changes them: make the file anew then
        expect(marks).toEqual(golden[name]);
        // the shots went everywhere: pots, cushions and jaws, balls hit
        expect(kinds.pot).toBeGreaterThan(20);
        expect(kinds.cushion).toBeGreaterThan(200);
        expect(kinds.balls).toBeGreaterThan(200);
    }, 60000);
});