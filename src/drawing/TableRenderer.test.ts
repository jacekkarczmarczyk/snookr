import { describe, expect, it } from 'vitest';
import type { XY } from './geometry';
import { TableRenderer } from './TableRenderer';

const RADIUS = 10;

/** The cue on a table with the x up the screen and the y to the right, 10 px a unit; the cue ball at (30, 50) */
function cueStyle(aim: XY, side?: number): string {
    const renderer = new TableRenderer();
    Object.assign(renderer, {
        cueElement: { offsetHeight: 8 },
        getScreenSize: (size: number) => size * 10,
        getScreenPosition: ({ x, y }: XY) => ({ x: y * 10, y: 600 - x * 10 }),
        getTablePosition: ({ x, y }: XY) => ({ x: (600 - y) / 10, y: x / 10 }),
    });
    return renderer.computeCueStyle({ ball: { x: 30, y: 50, radius: RADIUS / 10 }, aim, distance: 5, side });
}

/** How far the style moves the cue to the right of the shot from the cue ball to the aim (px) */
function toTheRight(style: string, aim: XY): number {
    const [, degrees, moved] = /rotate\((.+)deg\) translateY\((.+)px\)/.exec(style)!;
    const turn = Number(degrees) * Math.PI / 180;
    const shift = { x: -Math.sin(turn) * Number(moved), y: Math.cos(turn) * Number(moved) };
    const shot = { x: aim.x - 500, y: aim.y - 300 };
    // the y of the screen goes down: right of (dx, dy) is (−dy, dx)
    return (shift.x * -shot.y + shift.y * shot.x) / Math.hypot(shot.x, shot.y);
}

describe('the cue on the table', () => {
    const aims = [{ x: 900, y: 300 }, { x: 100, y: 300 }, { x: 500, y: 100 }, { x: 500, y: 500 }, { x: 640, y: 170 }];

    it('moves to the side of the spin, whatever the direction of the shot (SNKR-138)', () => {
        for (const aim of aims) {
            expect(toTheRight(cueStyle(aim, 0.5), aim)).toBeCloseTo(0.5 * RADIUS);
            expect(toTheRight(cueStyle(aim, -0.25), aim)).toBeCloseTo(-0.25 * RADIUS);
        }
    });

    it('stays behind the middle of the cue ball without a side spin; the direction is the same with it', () => {
        for (const aim of aims) {
            expect(toTheRight(cueStyle(aim), aim)).toBeCloseTo(0);
            const direction = (style: string) => /rotate\((.+?)deg\)/.exec(style)![1];
            expect(direction(cueStyle(aim, 0.5))).toBe(direction(cueStyle(aim)));
        }
    });
});
