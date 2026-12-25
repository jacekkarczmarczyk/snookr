import { describe, expect, it } from 'vitest';
import { pocketAim, pocketMouths } from './pocketAim';

// the side pocket at the top of the pool table and its corner pocket on the left, as the table has them
const SIDE = { from: { x: 52.61, y: 49.67 }, to: { x: 52.61, y: 55.09 }, radius: 0.23 };
const CORNER = { from: { x: 49.01, y: 3.16 }, to: { x: 53.22, y: 7.37 }, radius: 0.84 };

describe('the point of a pocket to send the ball at (SNKR-88)', () => {
    it('is the middle of the mouth for a ball straight in front of it', () => {
        const aim = pocketAim({ x: 40, y: 52.38 }, SIDE, 1);

        expect(aim.x).toBeCloseTo(52.61, 2);
        expect(aim.y).toBeCloseTo(52.38, 0);
        // the half of the mouth less the ball and the tip
        expect(aim.clearance).toBeCloseTo(2.71 - 1.23, 1);
    });

    it('lets a ball into the side pocket at 50° clear of the near jaw, where the line to the centre of the pocket catches it', () => {
        const ball = { x: 40, y: 37.38 };
        const aim = pocketAim(ball, SIDE, 1);

        expect(aim.clearance).toBeGreaterThan(0.4);
        expect(aim.y).toBeGreaterThan(SIDE.from.y);
        expect(aim.y).toBeLessThan(SIDE.to.y);
        // the centre of the pocket, behind the cushion: the line passes the near tip closer than the ball and the tip
        const centre = { x: 54.9, y: 52.38 };
        const along = { x: centre.x - ball.x, y: centre.y - ball.y };
        const length = Math.hypot(along.x, along.y);
        const near = Math.abs((SIDE.from.x - ball.x) * along.y - (SIDE.from.y - ball.y) * along.x) / length;
        expect(near).toBeLessThan(1 + SIDE.radius);
    });

    it('has no room left for a side pocket from too steep an angle', () => {
        expect(pocketAim({ x: 50, y: 30 }, SIDE, 1).clearance).toBeLessThan(0);
    });

    it('sends a ball along the cushion into the corner past the far jaw', () => {
        // the ball on the top cushion, rolling to the left corner
        const aim = pocketAim({ x: 51.38, y: 30 }, CORNER, 1);

        expect(aim.clearance).toBeGreaterThan(0);
    });

    it('finds the mouths among the rounded ends of the cushions', () => {
        const arcs = [
            { center: { x: 49.01, y: 3.16 }, radius: 0.84 },
            { center: { x: 52.61, y: 49.67 }, radius: 0.23 },
            { center: { x: 53.22, y: 7.37 }, radius: 0.84 },
            { center: { x: 52.61, y: 55.09 }, radius: 0.23 },
        ];

        // the nearer tip first
        expect(pocketMouths([{ x: 54.9, y: 52.38 }, { x: 53.25, y: 3.13 }], arcs)).toEqual([SIDE, { from: CORNER.to, to: CORNER.from, radius: 0.84 }]);
    });
});
