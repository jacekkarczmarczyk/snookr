import { describe, expect, it } from 'vitest';
import { boundsOf, stepLines, tryLines } from './shotLines';
import type { LineBall, LineScene } from './shotLines';
import type { ApiTable, XY } from './types';

const mouth = (x1: number, y1: number, x2: number, y2: number) => ({ from: { x: x1, y: y1 }, to: { x: x2, y: y2 }, radius: 0.5 });

/** A table 50 × 100, the cushions at 0 and 50, 0 and 100; the corner pockets, the middle ones; balls of the radius 1 */
const pockets: ApiTable['pockets'] = [
    { id: 0, x: 51, y: 50, radius: 3, along: 'middle', across: 'top', mouth: mouth(50, 47, 50, 53) },
    { id: 1, x: -1, y: 50, radius: 3, along: 'middle', across: 'bottom', mouth: mouth(0, 47, 0, 53) },
    { id: 2, x: 51, y: -1, radius: 3, along: 'left', across: 'top', mouth: mouth(46, 0, 50, 4) },
    { id: 3, x: -1, y: -1, radius: 3, along: 'left', across: 'bottom', mouth: mouth(0, 4, 4, 0) },
    { id: 4, x: 51, y: 101, radius: 3, along: 'right', across: 'top', mouth: mouth(46, 100, 50, 96) },
    { id: 5, x: -1, y: 101, radius: 3, along: 'right', across: 'bottom', mouth: mouth(0, 96, 4, 100) },
];

/** The cue ball first (the id 0) */
function scene(...balls: [number, number][]): LineScene {
    return { bounds: { x0: 0, x1: 50, y0: 0, y1: 100 }, pockets, balls: balls.map(([x, y]) => ({ x, y, radius: 1 })), cue: 0 };
}

const at = (where: LineScene, id: number): LineBall => where.balls[id]!;
const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
const degrees = (a: XY, b: XY) => Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;

describe('the lines of a step of the plan (SNKR-151)', () => {
    it('a pot: the cue ball to where it hits the ball, the ball into the mouth of the pocket', () => {
        const table = scene([25, 70], [15, 30]);
        const { cue, balls } = stepLines({ ball: 1, pocket: 3 }, at(table, 0), table);

        expect(cue).toHaveLength(2);
        expect(distance(cue[1], at(table, 1))).toBeCloseTo(2);
        expect(balls).toHaveLength(1);
        expect(balls[0]).toHaveLength(2);
        // the cue ball stands behind the ball on the line to the pocket
        expect(degrees(cue[1], at(table, 1))).toBeCloseTo(degrees(balls[0][0], balls[0][1]));
        expect(balls[0][1].x + balls[0][1].y).toBeCloseTo(4);
    });

    it('a bank: off the cushion of the rail as in a mirror, not straight from the ball to the pocket', () => {
        const table = scene([25, 70], [10, 40]);
        const [way] = stepLines({ ball: 1, pocket: 0, rails: [1] }, at(table, 0), table).balls;

        expect(way).toHaveLength(3);
        // the centre of the ball a radius off the cushion
        expect(way[1].x).toBeCloseTo(1);
        expect(degrees(way[0], way[1])).toBeCloseTo(180 - degrees(way[1], way[2]), 6);
        expect(way[2].x).toBeCloseTo(50);
    });

    it('a bank without the rails told goes off the cushion with the fullest free hit', () => {
        const table = scene([25, 70], [10, 40]);
        const lines = stepLines({ ball: 1, pocket: 0, kind: 'bank' }, at(table, 0), table);
        expect(lines.balls[0]).toHaveLength(3);
        expect(lines.balls[0][1].x).toBeCloseTo(1);
    });

    it('a bank off two cushions', () => {
        const table = scene([25, 70], [20, 30]);
        const [way] = stepLines({ ball: 1, pocket: 5, rails: [2, 3] }, at(table, 0), table).balls;
        expect(way).toHaveLength(4);
        expect(way[1].y).toBeCloseTo(1);
        expect(way[2].x).toBeCloseTo(49);
    });

    it('a kick: the cue ball off the cushion before the ball', () => {
        const table = scene([25, 70], [5, 6]);
        for (const step of [{ cueRails: [1] }, { kind: 'kick' as const }]) {
            const { cue } = stepLines({ ball: 1, pocket: 3, ...step }, at(table, 0), table);
            expect(cue).toHaveLength(3);
            expect(distance(cue[2], at(table, 1))).toBeCloseTo(2);
        }
    });

    it('a combination: the cue ball to the first ball, this one to the next, the last one to the pocket', () => {
        const table = scene([30, 60], [6, 7], [15, 25]);
        const { cue, balls } = stepLines({ ball: 1, pocket: 3, kind: 'combo', via: [2] }, at(table, 0), table);

        expect(distance(cue.at(-1)!, at(table, 2))).toBeCloseTo(2);
        expect(balls).toHaveLength(2);
        expect(balls[0][0]).toEqual({ x: 15, y: 25 });
        expect(distance(balls[0][1], at(table, 1))).toBeCloseTo(2);
        expect(balls[1][0]).toEqual({ x: 6, y: 7 });
    });

    it('a carom: the cue ball goes on off the first ball into the other', () => {
        const table = scene([40, 60], [5, 6], [30, 30]);
        const { cue, balls } = stepLines({ ball: 1, pocket: 3, kind: 'carom', via: [2] }, at(table, 0), table);

        const contact = cue.at(-1)!;
        expect(distance(contact, at(table, 2))).toBeCloseTo(2);
        expect(balls[0][0]).toEqual(contact);
        expect(distance(balls[0][1], at(table, 1))).toBeCloseTo(2);
        // along the tangent: square to the line of the centres
        expect(Math.abs(degrees(contact, balls[0][1]) - degrees(contact, at(table, 2)))).toBeCloseTo(90);
    });

    it('a safety: only the cue ball to the ball; none without the place it plays from', () => {
        const table = scene([25, 70], [15, 30]);
        const lines = stepLines({ ball: 1, kind: 'safety' }, at(table, 0), table);
        expect(lines.balls).toEqual([]);
        expect(lines.cue).toHaveLength(2);
        expect(stepLines({ ball: 1, pocket: 3 }, null, table)).toMatchObject({ cue: [], balls: [[{ x: 15, y: 30 }, {}]] });
    });

    it('falls back to the straight line when the rails told lead nowhere', () => {
        const table = scene([25, 70], [15, 30]);
        // no way off this cushion into the pocket on it
        expect(stepLines({ ball: 1, pocket: 3, rails: [2, 2] }, at(table, 0), table).balls[0]).toHaveLength(2);
    });
});

describe('the lines of a shot only thought about (SNKR-152)', () => {
    it('the cue ball to the first ball, this one on till a cushion, off it and further', () => {
        const table = scene([25, 70], [25, 40]);
        const { cue, ball } = tryLines({ x: 25, y: 10 }, table);
        expect(cue).toEqual([{ x: 25, y: 70 }, { x: 25, y: 42 }]);
        expect(ball.map(({ y }) => y)).toEqual([40, 1, 99]);
    });

    it('off the cushions before the ball, and into a pocket', () => {
        const table = scene([20, 60], [4, 5]);
        const kick = tryLines({ x: 1, y: 40 }, table);
        expect(kick.cue.length).toBeGreaterThan(2);
        expect(kick.cue[1].x).toBeCloseTo(1);

        const pot = tryLines({ x: 5.4, y: 6.4 }, table);
        expect(pot.ball).toHaveLength(2);
        expect(pot.ball[1].x + pot.ball[1].y).toBeCloseTo(4);
    });

    it('stops at the ball in the way of the ball', () => {
        const { ball } = tryLines({ x: 25, y: 10 }, scene([25, 70], [25, 40], [25, 20]));
        expect(ball.map(({ y }) => y)).toEqual([40, 22]);
    });

    it('the cue ball after the ball: rolling about 30° off its way at a half ball hit, the tangent or back with a draw', () => {
        // the ball a radius aside: the centres 30° off the way of the cue ball
        const table = scene([25, 80], [26, 50]);
        const turned = (forward?: number) => {
            const { cue, after } = tryLines({ x: 25, y: 10 }, table, forward);
            expect(after[0]).toEqual(cue.at(-1));
            return 90 - degrees(after[1], after[0]);
        };
        // towards the side of the table away from the ball
        expect(turned()).toBeCloseTo(33.7, 1);
        expect(turned(0.8)).toBeCloseTo(33.7, 1);
        expect(turned(-0.5)).toBeCloseTo(60, 1);
        expect(turned(-1)).toBeGreaterThan(90);
    });

    it('the cue ball after a full hit: on behind the ball, stops, comes back', () => {
        const table = scene([25, 70], [25, 40]);
        const after = (forward: number) => tryLines({ x: 25, y: 10 }, table, forward).after.map(({ y }) => y);
        expect(after(0)[1]).toBeCloseTo(1);
        expect(after(-0.5)).toEqual([]);
        expect(after(-1)[1]).toBeCloseTo(99);
    });
});

describe('the cushions of a table without the pool layout', () => {
    it('come from the long straight ones, not from the jaws of the pockets', () => {
        const line = (x1: number, y1: number, x2: number, y2: number) => ({ kind: 'line' as const, from: { x: x1, y: y1 }, to: { x: x2, y: y2 } });
        const cushions = [line(2, 5, 2, 95), line(48, 95, 48, 5), line(5, 2, 45, 2), line(45, 98, 5, 98), line(0, 3, 0, 5), line(2, 5, 0, 3)];
        expect(boundsOf({ pool: null, cushions, width: 50, length: 100 } as unknown as ApiTable)).toEqual({ x0: 2, x1: 48, y0: 2, y1: 98 });
    });
});
