import { describe, expect, it } from 'vitest';
import { withReds } from './SnookrGameLoader';
import type { SnookrGameConfig } from './SnookrGameLoader';

const balls: SnookrGameConfig['balls'] = [
    { type: 'white', radius: 1.5, position: { x: 43, y: 111 } },
    { type: 'pink', radius: 1.5, position: { x: 37.867, y: 37.99 } },
    { type: 'red', radius: 1.5, position: { x: 37.867, y: 34.981 } },
    { type: 'red', radius: 1.5, position: { x: 36, y: 32 } },
];

const reds = (list: SnookrGameConfig['balls']) => list.filter(ball => ball.type === 'red');

describe('triangle of reds', () => {
    it.each([15, 10, 6])('racks %i reds with the apex on the apex spot', count => {
        const rack = reds(withReds(balls, count));
        expect(rack).toHaveLength(count);
        expect(rack[0].position.x).toBe(37.867);
        expect(rack[0].position.y).toBeCloseTo(34.981, 6);
        expect(Math.max(...rack.map(ball => ball.position.y))).toBeCloseTo(34.981, 6);
    });

    it('keeps the other balls and leaves no two balls overlapping', () => {
        const result = withReds(balls, 15);
        expect(result.filter(ball => ball.type !== 'red')).toHaveLength(2);
        for (const a of result) {
            for (const b of result) {
                if (a !== b) {
                    expect(Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y)).toBeGreaterThanOrEqual(2 * a.radius);
                }
            }
        }
    });

    it('is symmetrical about the apex', () => {
        const rack = reds(withReds(balls, 6));
        const sumX = rack.reduce((carry, ball) => carry + ball.position.x, 0);
        expect(sumX / rack.length).toBeCloseTo(37.867, 6);
    });

    it('rejects a number that is not triangular', () => {
        expect(() => withReds(balls, 7)).toThrow();
    });

    it('leaves a game without reds alone', () => {
        const noReds = balls.filter(ball => ball.type !== 'red');
        expect(withReds(noReds, 6)).toBe(noReds);
    });
});
