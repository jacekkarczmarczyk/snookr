import { describe, expect, it } from 'vitest';
import { progressArc, pulse } from './waitPainter';

describe('Claude thinks (SNKR-233)', () => {
    const times = Array.from({ length: 2000 }, (_, i) => i * 8);

    it('the robot fades to a half and back, never at once', () => {
        const seen = times.map(pulse);
        expect(Math.min(...seen)).toBeCloseTo(0.2, 2);
        expect(Math.max(...seen)).toBeCloseTo(0.8, 2);
        expect(Math.max(...seen.slice(1).map((each, i) => Math.abs(each - seen[i])))).toBeLessThan(0.01);
    });

    it('the arc grows and shrinks, both its ends go only forward and without jumps', () => {
        const arcs = times.map(progressArc);
        const lengths = arcs.map(({ from, to }) => to - from);
        expect(Math.min(...lengths)).toBeGreaterThan(0.25);
        expect(Math.max(...lengths)).toBeLessThan(1.51 * Math.PI);
        const step = (one: number, other: number) => Math.atan2(Math.sin(other - one), Math.cos(other - one));
        for (const end of ['from', 'to'] as const) {
            const steps = arcs.slice(1).map((arc, i) => step(arcs[i][end], arc[end]));
            expect(Math.min(...steps)).toBeGreaterThan(0);
            expect(Math.max(...steps)).toBeLessThan(0.3);
        }
    });
});
