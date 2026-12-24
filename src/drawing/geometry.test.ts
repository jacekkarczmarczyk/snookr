import { describe, expect, it } from 'vitest';
import { cutWay, momentAt, wayLength } from './geometry';

describe('the ways of the balls (SNKR-164)', () => {
    const way = [{ x: 0, y: 0, t: 0 }, { x: 10, y: 0, t: 10 }, { x: 10, y: 20, t: 20 }];

    it('has the length of all its legs', () => {
        expect(wayLength(way)).toBe(30);
        expect(wayLength([])).toBe(0);
    });

    it('is cut between two lengths, through the corners', () => {
        expect(cutWay(way, 5, 15)).toEqual([{ x: 5, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 5 }]);
        expect(cutWay(way, 25, 100)).toEqual([{ x: 10, y: 15 }, { x: 10, y: 20 }]);
        expect(cutWay(way, 5, 5)).toEqual([]);
    });

    it('tells where the ball is at the time, at its ends before and after', () => {
        expect(momentAt(way, 15)).toEqual({ x: 10, y: 10 });
        expect(momentAt(way, -1)).toMatchObject({ x: 0, y: 0 });
        expect(momentAt(way, 99)).toMatchObject({ x: 10, y: 20 });
    });
});
