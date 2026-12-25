import { beforeAll, describe, expect, it } from 'vitest';
import pool from '../../public/games/pool.json';
import { Point } from '../classes/Point';
import { SnookrBall } from '../classes/SnookrBall';
import { SnookrBallSet } from '../classes/SnookrBallSet';
import { SnookrGame } from '../classes/SnookrGame';
import { createPoolTable, EIGHT_BALL_RACK, poolBalls } from '../classes/snookrPoolTable';
import { SnookrTableBoundaryPoint } from '../classes/SnookrTableBoundaryPoint';
import { SnookrTablePot } from '../classes/SnookrTablePot';
import { claudePlayer, LEVEL_TRAITS } from './traits';
import type { ClaudeTraits } from './traits';
import { TRIAL_NAMES, TraitTrials } from './traitTrials';

/** The 9 ft table as SnookrGameLoader makes it (without the resources) */
function poolGame(): SnookrGame {
    const table = createPoolTable('9');
    const game = new SnookrGame();
    // the strongest shot goes by the length of the table (SnookrGameLoader)
    const { layout } = table;
    game.setPhysicsSettings({ ...pool.physicsSettings, maxShotPower: pool.physicsSettings.maxShotPower * (layout.y1 - layout.y0) / (3569 / 26.25) });
    game.setTableSize(table.width, table.length);
    game.setTableBoundaryPoints(table.boundaryPoints.map(point => new SnookrTableBoundaryPoint(point.position.x, point.position.y, point.d)));
    game.setTablePots(table.pots.map(pot => new SnookrTablePot(pot.center.x, pot.center.y, pot.radius)));
    game.setBallSet(new SnookrBallSet(poolBalls(table, EIGHT_BALL_RACK).map(ball => new SnookrBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y), ball.number ?? null))));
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
