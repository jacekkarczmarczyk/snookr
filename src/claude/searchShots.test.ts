import { describe, expect, it, vi } from 'vitest';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { copyTable } from '../shots/shotSearch';
import type { FoundShot } from '../shots/shotSearch';
import { playShot } from '../shots/simulateShot';
import { Game } from '../table/Game';
import { setTableShape } from '../table/tableShape';
import { recordedTable } from '../table/testing';
import { searchHere } from './searchShots';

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

const starts = (game: Game, shots: readonly FoundShot[]) => new Set(shots.map(shot => playShot(game, shot).shotData.getLog().getEvents()[0].type));

// thousands of shots are rolled: slow on a busy machine
describe('the search of all the parts (SNKR-237)', { timeout: 30_000 }, () => {
    it('plays straight to a ball; off a cushion first only when it is asked for or there is no other way', async () => {
        const open = table([[0, 22, 26], [5, 12, 12.5]]);
        expect(starts(open, await searchHere(copyTable(open), { ball: 1, ...ONE }))).toEqual(new Set(['balls']));
        expect(starts(open, await searchHere(copyTable(open), { ball: 1, kick: 1, ...ONE }))).toEqual(new Set(['cushion']));
        // the 8 in the way
        const hidden = table([[0, 25, 60], [5, 12, 12.5], [8, 24, 57.4]]);
        const found = await searchHere(copyTable(hidden), { ball: 1, first: 1, ...ONE });
        expect(found.length).toBeGreaterThan(0);
        expect(starts(hidden, found)).toEqual(new Set(['cushion']));
    });

    it('given up: goes no further', async () => {
        const run = new AbortController();
        const onTries = vi.fn(() => run.abort());
        const game = table([[0, 22, 26], [5, 12, 12.5]]);
        await searchHere(copyTable(game), { ball: 1, near: [{ ball: 0, x: 0, y: 0, within: 0 }] }, { signal: run.signal, onTries });
        expect(onTries).toHaveBeenCalledOnce();
    });
});
