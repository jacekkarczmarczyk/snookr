import { describe, expect, it } from 'vitest';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { Game } from '../table/Game';
import { setTableShape } from '../table/tableShape';
import { recordedTable } from '../table/testing';
import { bestShots, copyTable, searchPart, searchParts, tableOf } from './shotSearch';
import type { ShotGoal } from './shotSearch';
import { playShot } from './simulateShot';

/** A 9 ft table: the white and the balls by their numbers */
function table(balls: [number, number, number][]): Game {
    const game = new Game();
    game.setPhysicsSettings({ maxShotPower: 3.5, cushionNose: 0.28 });
    game.setBallSet(new TableBallSet(balls.map(([number, x, y]) => new TableBall(1, number ? 'pool' : 'white', Point.create(x, y), number))));
    setTableShape(game, recordedTable());
    return game;
}

/** One power and no spin: the search is quick */
const ONE = { minPower: 40, maxPower: 50, spin: { forward: 0, side: 0 } };

const search = (game: Game, goal: ShotGoal, parts = 3) => {
    const { x, y } = copyTable(game).balls[0];
    return bestShots(searchParts(goal).slice(0, parts).flatMap(part => searchPart(game, goal, part).found), { x, y }, 5);
};

// thousands of shots are rolled: slow on a busy machine
describe('the search for a shot (SNKR-237)', { timeout: 30_000 }, () => {
    // near the bottom left pocket (3), the cue ball almost behind it
    const easy: [number, number, number][] = [[0, 22, 26], [5, 12, 12.5], [8, 40, 80]];

    it('the copy of the table rolls the balls the same way', () => {
        const game = table(easy);
        const copy = tableOf(JSON.parse(JSON.stringify(copyTable(game))) as ReturnType<typeof copyTable>);
        const shot = { aimAt: { x: 30, y: 60 }, power: 70, spin: { forward: 0.4, side: 0.2 } };
        const places = (each: Game) => playShot(each, shot).copies.map(ball => [ball.getPosition().getX(), ball.getPosition().getY(), ball.isPotted()]);
        expect(places(copy)).toEqual(places(game));
    });

    it('pots the ball in the pocket pointed at, the easy way first', () => {
        const game = table(easy);
        const [best] = search(game, { ball: 1, pocket: 3, ...ONE });
        const { copies, shotData } = playShot(game, best);
        expect(shotData.getBallsPotted().map(ball => copies.indexOf(ball as TableBall))).toEqual([1]);
        expect(best).toMatchObject({ ball: 1 });
        expect(best.ease).toBeGreaterThan(0.5);
    });

    it('off so many cushions as asked for', () => {
        const game = table(easy);
        const [kick] = search(game, { ball: 1, kick: 1, ...ONE });
        const events = playShot(game, kick).shotData.getLog().getEvents();
        const first = events.findIndex(({ type }) => type === 'balls');
        expect(events.slice(0, first).map(({ type }) => type)).toEqual(['cushion']);
    });

    it('the balls end as asked for; nothing when it cannot be done', () => {
        const game = table(easy);
        const goal: ShotGoal = { ball: 1, pocket: 3, near: [{ ball: 0, x: 20, y: 40, within: 25 }], alone: true, kick: 0, minPower: 20, maxPower: 45, spin: { forward: 0, side: 0 } };
        const [found] = search(game, goal);
        expect(playShot(game, found).cueBall.getPosition().getDistance(Point.create(20, 40))).toBeLessThanOrEqual(25);
        expect(search(game, { ball: 1, pocket: 3, apart: [{ ball: 0, from: 2, distance: 1000 }], ...ONE })).toEqual([]);
    });

    it('a rail kiss: straight to the ball, it goes off the cushion, over the other ball, in', () => {
        const game = table([[0, 32, 72], [9, 11, 38], [7, 10.3, 19]]);
        const [found] = search(game, { ball: 1, kiss: 2, kick: 0, minPower: 20, maxPower: 45, spin: { forward: 0, side: 0 } });
        const events = playShot(game, found).shotData.getLog().getEvents().map(({ type }) => type);
        expect(events[0]).toBe('balls');
        expect(events.indexOf('cushion')).toBeLessThan(events.lastIndexOf('balls'));
        expect(events).toContain('pot');
    });

    it('takes the powers and the spin asked for', () => {
        expect(searchParts({ minPower: 60, spin: { forward: 0, side: 0.5 } })).toEqual([65, 85].map(power => ({ power, spin: { forward: 0, side: 0.5 } })));
        expect(searchParts({ minPower: 50, maxPower: 60 }).every(({ power }) => power === 55)).toBe(true);
        expect(searchParts({})[0]).toEqual({ power: 45, spin: { forward: 0, side: 0 } });
    });
});
