import { describe, expect, it } from 'vitest';
import golden from './flatPhysics.golden.json';
import { playShot } from '../shots/simulateShot';
import type { PlayedShot, SimulatedShot } from '../shots/simulateShot';
import type { XY } from '../api/types';
import { getPushedBall, getTouchingBalls, ShotRecorder } from '../rules';
import { Point } from '../math/Point';
import { TableBall } from './TableBall';
import type { BallType } from './TableBall';
import { TableBallSet } from './TableBallSet';
import { cueLaunch } from './cueLaunch';
import { PHYSICS_VERSION } from './flatPhysics';
import { Game } from '../table/Game';
import { setTableShape } from '../table/tableShape';
import type { TableShape } from '../table/tableShape';

/**
 * What the golden file keeps of a game: its own table and balls (those of the game may change, the records keep theirs)
 * and the marks of the shots, see fingerprint
 */
interface GoldenGame {
    maxShotPower: number;
    table: TableShape;
    balls: { type: BallType; number: number | null; x: number; y: number }[];
    marks: string[];
}

/** By the MAJOR of the physics, then by the game */
const GOLDEN = golden as unknown as Record<string, Record<'snooker' | '8-ball', GoldenGame> | undefined>;
const [MAJOR] = PHYSICS_VERSION.split('.');

function gameOf({ maxShotPower, table, balls }: GoldenGame): Game {
    const game = new Game();
    game.setBallSet(new TableBallSet(balls.map(({ type, number, x, y }) => new TableBall(1, type, Point.create(x, y), number))));
    game.setPhysicsSettings({ maxShotPower });
    setTableShape(game, table);
    return game;
}

/**
 * The shot rolled step by step as the game rolls it on the table (Physics.recalculatePositions), with the
 * power of the hits of the balls of every step (the sound).
 */
function playStepByStep(game: Game, shot: SimulatedShot): PlayedShot & { hits: number[] } {
    const copies = game.getBallSet().map(ball => {
        const copy = new TableBall(ball.getBallRadius(), ball.getBallType(), ball.getPosition(), ball.getBallNumber());
        if (ball.isPotted()) {
            copy.setPotted();
        }
        return copy;
    });
    const set = new TableBallSet(copies);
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
    cueBall.setRollSpeed(launch.rollSpeed);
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
    const id = (ball: TableBall | null) => ball ? copies.indexOf(ball) : null;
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
function* shots(game: Game, count: number, seed: number): Generator<SimulatedShot> {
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
        { name: 'snooker' as const, seed: 20261223 },
        { name: '8-ball' as const, seed: 117 },
    ])('rolls random shots on the table of $name as before, the same step by step (the game) and at once (the simulation)', ({ name, seed }) => {
        const kept = GOLDEN[MAJOR]?.[name];
        if (!kept) {
            throw new Error(`flatPhysics.golden.json has no physics ${MAJOR}: add it with the tables of the one before and the marks of this one`);
        }
        const game = gameOf(kept);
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
        // every number of every shot. Another one is another physics: the records of the matches are not played with it, so
        // it needs the next MAJOR of PHYSICS_VERSION (SNKR-195), and its marks go to the file under that one
        expect(marks, `the balls go elsewhere than in the physics ${PHYSICS_VERSION}`).toEqual(kept.marks);
        // the shots went everywhere: pots, cushions and jaws, balls hit
        expect(kinds.pot).toBeGreaterThan(20);
        expect(kinds.cushion).toBeGreaterThan(200);
        expect(kinds.balls).toBeGreaterThan(200);
    }, 60000);
});