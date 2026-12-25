import { beforeAll, describe, expect, it } from 'vitest';
import pool from '../../public/games/pool.json';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { Game } from '../table/Game';
import { createPoolTable, EIGHT_BALL_RACK, poolBalls } from '../table/poolTable';
import { TableBoundaryPoint } from '../physics/TableBoundaryPoint';
import { TablePot } from '../physics/TablePot';
import { claudePlayer, LEVEL_TRAITS } from '../players/traits';
import type { ClaudeTraits } from '../players/traits';
import { TRIAL_NAMES, TraitTrials } from './traitTrials';

/** The 9 ft table as GameLoader makes it (without the resources) */
function poolGame(): Game {
    const table = createPoolTable('9');
    const game = new Game();
    // the strongest shot goes by the length of the table (GameLoader)
    const { layout } = table;
    game.setPhysicsSettings({ ...pool.physicsSettings, maxShotPower: pool.physicsSettings.maxShotPower * (layout.y1 - layout.y0) / (3569 / 26.25) });
    game.setTableSize(table.width, table.length);
    game.setTableBoundaryPoints(table.boundaryPoints.map(point => new TableBoundaryPoint(point.position.x, point.position.y, point.d)));
    game.setTablePots(table.pots.map(pot => new TablePot(pot.center.x, pot.center.y, pot.radius)));
    game.setBallSet(new TableBallSet(poolBalls(table, EIGHT_BALL_RACK).map(ball => new TableBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y), ball.number ?? null))));
    game.getTable().setPoolLayout(table.layout);
    return game;
}

describe('what the traits of a player give on the table (SNKR-142)', () => {
    let trials: TraitTrials;
    beforeAll(() => {
        trials = new TraitTrials(poolGame());
        TRIAL_NAMES.forEach(name => trials.prepare(name));
    }, 30000);

    const club = (traits: Partial<ClaudeTraits>) => claudePlayer('club', { ...LEVEL_TRAITS.club, ...traits });

    it('an exact hand makes every trial, the cue ball right where it should be', () => {
        for (const name of TRIAL_NAMES) {
            const { potted, off } = trials.measure(name, claudePlayer('efren'));
            expect(potted).toBe(100);
            expect(off).toBeCloseTo(0, 6);
        }
    });

    it('a higher trait gives a better result of its own trials', () => {
        const [weak, strong] = [20, 80];
        expect(trials.measure('easy', club({ accuracy: weak })).potted).toBeLessThan(trials.measure('easy', club({ accuracy: strong })).potted);
        expect(trials.measure('long', club({ accuracy: weak })).potted).toBeLessThan(trials.measure('long', club({ accuracy: strong })).potted);
        expect(trials.measure('hard', club({ touch: weak })).potted).toBeLessThan(trials.measure('hard', club({ touch: strong })).potted);
        expect(trials.measure('position', club({ touch: weak })).off).toBeGreaterThan(trials.measure('position', club({ touch: strong })).off);
        expect(trials.measure('bank', club({ eye: weak })).potted).toBeLessThan(trials.measure('bank', club({ eye: strong })).potted);
    }, 30000);

    it('the eye changes only the bank', () => {
        expect(trials.measure('long', club({ eye: 0 }))).toEqual(trials.measure('long', club({ eye: 100 })));
    });
});
