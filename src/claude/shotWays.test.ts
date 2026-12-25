import { describe, expect, it } from 'vitest';
import { Point } from '../classes/Point';
import { SnookrBall } from '../classes/SnookrBall';
import { SnookrBallSet } from '../classes/SnookrBallSet';
import { distance, wayLength } from '../drawing/geometry';
import { rollTime, shotWays } from './shotWays';
import { simulateShot } from './simulateShot';
import type { SimulatedShot } from './simulateShot';
import { snookerGame } from './testing';

/** The cue ball first, then reds, on the table 100 × 200 with the corner pocket at (5, 5) */
function game(...balls: [number, number][]) {
    const set = snookerGame();
    set.setBallSet(new SnookrBallSet(balls.map(([x, y], index) => new SnookrBall(1, index ? 'red' : 'white', Point.create(x, y)))));
    return set;
}

const LENGTH = 190;
const CORNER = { x: 5, y: 5 };

describe('the ways of the balls in a shot (SNKR-164)', () => {
    it('a pot: the cue ball to the ball, the ball into the pocket, the cue ball where the game leaves it', () => {
        const table = game([40, 40], [20, 20]);
        const shot: SimulatedShot = { aimAt: CORNER, power: 30, spin: { forward: -0.8, side: 0 } };
        const { cue, balls, after, pace } = shotWays(table, shot, LENGTH);

        expect(cue[0]).toEqual({ x: 40, y: 40, t: 0 });
        expect(distance(cue.at(-1)!, { x: 20, y: 20 })).toBeCloseTo(2, 1);
        expect(balls).toHaveLength(1);
        expect(balls[0]).toMatchObject({ id: 1, aside: false, until: pace.at(-1)!.t });
        expect(distance(balls[0].way.at(-1)!, CORNER)).toBeLessThan(4);

        const frame = table.getRuleset().startFrame(0, table.getBallSet().map(ball => ball));
        const left = simulateShot(table, frame, [0, 0], shot);
        expect(left.potted).toEqual([1]);
        expect(after.at(-1)!.x).toBeCloseTo(left.balls[0].x, 9);
        expect(after.at(-1)!.y).toBeCloseTo(left.balls[0].y, 9);
        // the backspin brings it back
        expect(after.at(-1)!.x).toBeGreaterThan(cue.at(-1)!.x);
        // nothing on the table has moved
        expect(table.getCueBall().getPosition()).toEqual(Point.create(40, 40));
    });

    it('the cue ball turns exactly where it hits the ball, whatever the step of the physics (SNKR-167)', () => {
        // half a ball aside: after the hit the cue ball leaves the line at once
        for (let far = 30; far < 42; far++) {
            const { cue, after } = shotWays(game([far, far], [20, 20]), { aimAt: { x: 21.5, y: 20.5 }, power: 40 }, LENGTH);
            expect(distance(cue.at(-1)!, { x: 20, y: 20 })).toBeCloseTo(2, 6);
            expect(after[0]).toEqual(cue.at(-1));
        }
    });

    it('a combination: the balls in the order they are hit, the first one till it hits the next', () => {
        const { cue, balls, pace } = shotWays(game([50, 50], [30, 30], [15, 15]), { aimAt: CORNER, power: 35 }, LENGTH);
        expect(balls.map(({ id, aside }) => [id, aside])).toEqual([[1, false], [2, false]]);
        expect(distance(cue.at(-1)!, { x: 30, y: 30 })).toBeCloseTo(2, 1);
        expect(balls[0].until).toBeGreaterThan(cue.at(-1)!.t);
        expect(balls[0].until).toBeLessThan(balls[1].until);
        expect(balls[1].until).toBe(pace.at(-1)!.t);
    });

    it('a carom: the cue ball goes on from the first ball to the one it pots', () => {
        // the first ball a little to the side of the line: hit thinner and thinner till the cue ball goes on to the other one
        const shots = [1.5, 1.6, 1.7, 1.8, 1.9, 1.95].map(aside => shotWays(game([50, 50], [12 + aside / Math.SQRT2, 12 - aside / Math.SQRT2], [8, 8]), { aimAt: CORNER, power: 30 }, LENGTH));
        const carom = shots.find(({ balls }) => balls.length === 2)!;
        expect(carom.balls.map(({ id, aside }) => [id, aside])).toEqual([[1, true], [2, false]]);
        expect(distance(carom.cue.at(-1)!, { x: 8, y: 8 })).toBeCloseTo(2, 1);
        // the way of the cue ball breaks at the first ball
        expect(wayLength(carom.cue)).toBeGreaterThan(distance(carom.cue[0], carom.cue.at(-1)!));
    });

    it('no pot: the ball hit first, no further than three lengths of the table; no ball hit: only the cue ball', () => {
        const table = game([50, 150], [50, 100]);
        const { balls, pace } = shotWays(table, { aimAt: { x: 50, y: 100 }, power: 100 }, LENGTH);
        expect(balls.map(({ id }) => id)).toEqual([1]);
        expect(pace.at(-1)!.way).toBeLessThan(3.1 * LENGTH);

        const miss = shotWays(table, { aimAt: { x: 90, y: 150 }, power: 10 }, LENGTH);
        expect(miss).toMatchObject({ balls: [], after: [] });
        expect(wayLength(miss.cue)).toBeGreaterThan(5);
    });

    it('only the cue ball: its way to the ball and after that, the same as in the whole shot (SNKR-170)', () => {
        const table = game([50, 150], [50, 100], [50, 97.9]);
        const shot = { aimAt: { x: 50.5, y: 100 }, power: 60 };
        const { cue, after, balls } = shotWays(table, shot, LENGTH, true);
        const all = shotWays(table, shot, LENGTH);
        expect(balls).toEqual([]);
        expect(cue).toEqual(all.cue);
        expect(after).toEqual(all.after);
        expect(wayLength(after)).toBeGreaterThan(5);
        // no ball hit: nothing but the cue ball anyway
        const miss = { aimAt: { x: 90, y: 150 }, power: 10 };
        expect(shotWays(table, miss, LENGTH, true)).toEqual(shotWays(table, miss, LENGTH));
    });

    it('out of time: the same ways, only shorter, never before a ball is hit (SNKR-170)', () => {
        const table = game([50, 150], [50, 100]);
        const shot = { aimAt: { x: 50.5, y: 100 }, power: 40 };
        const all = shotWays(table, shot, LENGTH);
        let asked = 0;
        const part = shotWays(table, shot, LENGTH, false, () => ++asked > 5);
        expect([all.whole, part.whole]).toEqual([true, false]);
        expect(part.cue).toEqual(all.cue);
        expect(part.balls[0].way.length).toBeGreaterThan(3);
        expect(part.balls[0].way.length).toBeLessThan(all.balls[0].way.length);
        expect(part.balls[0].way).toEqual(all.balls[0].way.slice(0, part.balls[0].way.length));
        expect(part.after).toEqual(all.after.slice(0, part.after.length));
    });

    it('a harder shot is shown longer, never longer than 2.6 s', () => {
        const table = game([50, 150], [50, 100]);
        const time = (power: number) => rollTime(shotWays(table, { aimAt: { x: 50, y: 100 }, power }, LENGTH), LENGTH);
        expect(time(10)).toBeGreaterThan(500);
        expect(time(25)).toBeGreaterThan(time(10));
        expect(time(100)).toBe(2600);
    });
});
