import { describe, expect, it } from 'vitest';
import { Point } from '../classes/Point';
import type { SnookrGame } from '../classes/SnookrGame';
import { bridgeTrouble, bridgeTroubleOf, railsOf } from './cueBridge';
import { CLAUDE_LEVELS, executeShot, seededRandom } from './levels';
import { snookerGame } from './testing';
import type { XY } from './types';

const RAILS = { x0: 0, x1: 50, y0: 0, y1: 100 };
const UP = { x: 0, y: 1 };
const trouble = (cueBall: XY, direction: XY, balls: XY[] = []) => bridgeTrouble(cueBall, direction, 1, RAILS, balls);

describe('the bridge of an awkward shot (SNKR-127)', () => {
    it('is the worst straight off a cushion the cue ball touches, easier askew, free along it and towards it', () => {
        const frozen = { x: 25, y: 1 };
        expect(trouble(frozen, UP)).toBe(1);
        expect(trouble(frozen, { x: 1, y: 1 })).toBeCloseTo(Math.SQRT1_2);
        expect(trouble(frozen, { x: 1, y: 0 })).toBe(0);
        expect(trouble(frozen, { x: 0.3, y: -1 })).toBe(0);
        // at each of the cushions
        expect(trouble({ x: 1, y: 50 }, { x: 1, y: 0 })).toBe(1);
        expect(trouble({ x: 49, y: 50 }, { x: -1, y: 0 })).toBe(1);
        expect(trouble({ x: 25, y: 99 }, { x: 0, y: -1 })).toBe(1);
    });

    it('fades with the distance from the cushion', () => {
        expect(trouble({ x: 25, y: 2.5 }, UP)).toBeCloseTo(0.5);
        expect(trouble({ x: 25, y: 4 }, UP)).toBe(0);
        expect(trouble({ x: 25, y: 50 }, UP)).toBe(0);
    });

    it('has a ball close behind the cue ball in the way of the cue, not one beside or in front', () => {
        const cueBall = { x: 25, y: 50 };
        expect(trouble(cueBall, UP, [{ x: 25, y: 48 }])).toBe(1);
        expect(trouble(cueBall, UP, [{ x: 25, y: 46 }])).toBeCloseTo(0.5);
        expect(trouble(cueBall, UP, [{ x: 25, y: 40 }])).toBe(0);
        expect(trouble(cueBall, UP, [{ x: 27, y: 50 }])).toBe(0);
        expect(trouble(cueBall, UP, [{ x: 25, y: 52 }])).toBe(0);
    });

    it('finds the cushions and the balls of the game', () => {
        // the cushions at 5 and 195, the ball of the radius 1
        const game = snookerGame();
        const up = { x: 50, y: 60 };
        game.getCueBall().setPosition(Point.create(50, 6));
        expect(bridgeTroubleOf(game, up)).toBe(1);
        game.getCueBall().setPosition(Point.create(50, 7.5));
        expect(bridgeTroubleOf(game, up)).toBeCloseTo(0.5);
        // the red at (50, 40) right behind the cue ball
        game.getCueBall().setPosition(Point.create(50, 42));
        expect(bridgeTroubleOf(game, up)).toBe(1);
        expect(bridgeTroubleOf(game, { x: 90, y: 42 })).toBe(0);
    });

    it('takes the noses of the cushions, not the ends of the pockets behind them', () => {
        const line = (x1: number, y1: number, x2: number, y2: number) => ({ getP1: () => Point.create(x1, y1), getP2: () => Point.create(x2, y2) });
        const lines = [line(4, 50, 4, 7), line(52, 7, 52, 50), line(7, 4, 49, 4), line(49, 100, 7, 100), line(0, 50, 0, 55), line(2, 5, 5, 2), line(54, 50, 56, 50)];
        const game = { getTable: () => ({ getTableWidth: () => 56 }), getTableBoundary: () => ({ getBoundaryElements: () => lines }) } as unknown as SnookrGame;
        expect(railsOf(game)).toEqual({ x0: 4, x1: 52, y0: 4, y1: 100 });
    });

    it('spoils the aim and the spin of a weaker player more, those of Efren not', () => {
        const cueBall = { x: 25, y: 1 };
        const shot = { aimAt: { x: 25, y: 61 }, power: 15, spin: { forward: 0, side: 0 } };
        const spread = (id: keyof typeof CLAUDE_LEVELS, awkward: number): number => {
            const random = seededRandom(9);
            const off = Array.from({ length: 3000 }, () => executeShot({ ...CLAUDE_LEVELS[id], blunderRate: 0 }, cueBall, shot, random, awkward).aimAt.x - 25);
            return Math.sqrt(off.reduce((sum, each) => sum + each * each, 0) / off.length);
        };
        const worse = (['amateur', 'club', 'pro', 'master'] as const).map(id => spread(id, 1) / spread(id, 0));
        expect(worse).toEqual([...worse].sort((a, b) => b - a));
        expect(worse[0]).toBeCloseTo(1 + CLAUDE_LEVELS.amateur.bridge, 1);
        expect(worse[3]).toBeLessThan(1.15);
        expect(spread('efren', 1)).toBe(0);
    });
});
