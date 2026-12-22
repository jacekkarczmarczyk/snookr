import { describe, expect, it } from 'vitest';
import { Point } from '../classes/Point';
import { SnookrBall } from '../classes/SnookrBall';
import { SnookrBallSet } from '../classes/SnookrBallSet';
import { cueLaunch } from '../classes/snookrCueLaunch';
import type { SnookrGame } from '../classes/SnookrGame';
import { BallSet } from '../rules';
import type { FrameState } from '../rules';
import { RotationRuleset, WPA_NINE_BALL } from '../rules/pool/RotationRuleset';
import { poolTable } from '../rules/testing';
import { simulateShot } from './simulateShot';
import { snookerGame } from './testing';

function start(game: SnookrGame): FrameState {
    return game.getRuleset().startFrame(0, BallSet.from(game.getBallSet()));
}

/**
 * The shot played on the table itself, step by step like the controller does.
 */
function playOnTable(game: SnookrGame, aimAt: Point, power: number, forward: number, side: number): void {
    const physics = game.getPhysics();
    const cueBall = game.getCueBall();
    const launch = cueLaunch(physics, cueBall.getPosition().createVectorTo(aimAt).normalize(power / 100 * physics.getSetting('maxShotPower')), forward, side);
    cueBall.setSpeed(launch.speed);
    cueBall.setForwardSpin(launch.forwardSpin);
    cueBall.setSideSpin(launch.sideSpin);
    while (!game.getBallSet().allStopped()) {
        physics.recalculatePositions(game.getBallSet(), 1);
    }
}

describe('the simulation of a shot', () => {
    it.each([
        { name: 'straight up the table into the blue, with back spin', aimAt: { x: 50, y: 41 }, power: 60, forward: -0.6, side: 0 },
        { name: 'a cut into the cushions with side spin', aimAt: { x: 58, y: 41 }, power: 90, forward: 0.3, side: -0.5 },
        { name: 'a soft shot at the blue', aimAt: { x: 50, y: 101 }, power: 15, forward: 0, side: 0.4 },
    ])('gives the same balls as the shot on the table: $name', ({ aimAt, power, forward, side }) => {
        const game = snookerGame();
        const result = simulateShot(game, start(game), [0, 0], { aimAt, power, spin: { forward, side } });

        playOnTable(game, Point.create(aimAt.x, aimAt.y), power, forward, side);
        const onTable = game.getBallSet().map((ball, id) => ({ id, x: ball.getPosition().getX(), y: ball.getPosition().getY(), potted: ball.isPotted() }));
        expect(result.balls).toEqual(onTable);
        expect(result.steps).toBeGreaterThan(0);
    });

    // WPBSA rules: at the start of the frame a red is the ball on; a colour hit first is a foul
    it('judges the shot by the rules of the game: the yellow first is a foul', () => {
        const game = snookerGame();
        const result = simulateShot(game, start(game), [0, 0], { aimAt: { x: 41, y: 161 }, power: 10 });

        expect(result.firstTouched).toBe(3);
        expect(result.message).toBe('snookerFoul');
        expect(result.points[1]).toBeGreaterThan(0);
    });

    // WPA 3.2: not the lowest ball first is a foul; WPA 5.7: the incoming player has the cue ball in hand anywhere
    it('pool: the same balls as on the table, and the rules of 9-ball', () => {
        const game = snookerGame();
        game.setBallSet(new SnookrBallSet([
            new SnookrBall(1, 'white', Point.create(50, 165)),
            new SnookrBall(1, 'yellow', Point.create(50, 100), 1),
            new SnookrBall(1, 'yellow', Point.create(70, 60), 2),
            new SnookrBall(1, 'yellow', Point.create(30, 60), 9),
        ]));
        const ruleset = new RotationRuleset(WPA_NINE_BALL, { numberOf: ball => (ball as SnookrBall).getBallNumber() ?? 0, table: poolTable() });
        game.setRuleset(ruleset);
        const state = { ...ruleset.startFrame(0, BallSet.from(game.getBallSet())), isBreak: false, inHand: null, ballOn: 1 };

        const foul = simulateShot(game, state, [0, 0], { aimAt: { x: 70, y: 60 }, power: 30 });
        expect(foul.firstTouched).toBe(2);
        expect(foul.nextPlayer).toBe(1);
        expect(foul.cueBallInHand).toBe(true);

        const legal = simulateShot(game, state, [0, 0], { aimAt: { x: 50, y: 101 }, power: 70, spin: { forward: 0.4, side: 0.3 } });
        expect(legal.firstTouched).toBe(1);
        playOnTable(game, Point.create(50, 101), 70, 0.4, 0.3);
        expect(legal.balls).toEqual(game.getBallSet().map((ball, id) => ({ id, x: ball.getPosition().getX(), y: ball.getPosition().getY(), potted: ball.isPotted() })));
    });

    it('puts the cue ball in hand where asked and gives its path', () => {
        const game = snookerGame();
        const result = simulateShot(game, start(game), [0, 0], { aimAt: { x: 60, y: 41 }, power: 30, cueBallAt: { x: 60, y: 165 }, path: true });

        expect(result.cuePath![0]).toEqual({ x: 60, y: 165 });
        expect(result.firstTouched).toBe(2);
        expect(result.cuePath!.length).toBeGreaterThan(2);
        // the table did not change
        expect(game.getCueBall().getPosition().getX()).toBe(50);
    });
});
