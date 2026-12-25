import { describe, expect, it } from 'vitest';
import { CLAUDE_LEVELS, executeShot, rehearsals, seededRandom } from './levels';
import type { ClaudeLevel } from './levels';
import type { ApiExecutedShot } from '../api/types';

const CUE = { x: 50, y: 165 };

function shot(power: number, side = 0): ApiExecutedShot {
    return { aimAt: { x: 50, y: 65 }, power, spin: { forward: 0, side } };
}

/** The angle of the executed shot against the asked one (degrees) */
function angleOff(asked: ApiExecutedShot, executed: ApiExecutedShot): number {
    const a = Math.atan2(asked.aimAt.y - CUE.y, asked.aimAt.x - CUE.x);
    const b = Math.atan2(executed.aimAt.y - CUE.y, executed.aimAt.x - CUE.x);
    return (b - a) * 180 / Math.PI;
}

function deviation(values: number[]): number {
    const mean = values.reduce((sum, each) => sum + each, 0) / values.length;
    return Math.sqrt(values.reduce((sum, each) => sum + (each - mean) ** 2, 0) / values.length);
}

function sample(level: ClaudeLevel, asked: ApiExecutedShot, count = 2000) {
    const random = seededRandom(42);
    return Array.from({ length: count }, () => executeShot(level, CUE, asked, random));
}

describe('the levels of Claude: the error of the shot', () => {
    it('gives the same errors for the same seed', () => {
        const first = sample(CLAUDE_LEVELS.club, shot(50), 5);
        const again = sample(CLAUDE_LEVELS.club, shot(50), 5);

        expect(first).toEqual(again);
        expect(first[0]).not.toEqual(first[1]);
    });

    it('Efren plays exactly the shot asked', () => {
        const asked = { aimAt: { x: 50.3, y: 65 }, power: 73, spin: { forward: -0.4, side: 0.2 } };

        expect(sample(CLAUDE_LEVELS.efren, asked, 10).every(each => JSON.stringify(each) === JSON.stringify(asked))).toBe(true);
    });

    it('goes up in the hand and in the simulations, the master without any (SNKR-65, SNKR-80)', () => {
        const order = ['amateur', 'club', 'pro', 'master', 'efren'] as const;
        expect(Object.keys(CLAUDE_LEVELS)).toEqual(order);
        for (let i = 1; i < order.length; i++) {
            expect(CLAUDE_LEVELS[order[i]].aimSigma).toBeLessThan(CLAUDE_LEVELS[order[i - 1]].aimSigma);
            expect(CLAUDE_LEVELS[order[i]].blunderRate).toBeLessThan(CLAUDE_LEVELS[order[i - 1]].blunderRate);
        }
        expect(order.map(id => CLAUDE_LEVELS[id].simulations)).toEqual([1, 10, 100, 0, 1000]);
    });

    it.each(['amateur', 'club', 'pro', 'master'] as const)('%s: the spread of the direction, the power and the spin as the level says', id => {
        // the everyday error, without the rare clear misses
        const level = { ...CLAUDE_LEVELS[id], blunderRate: 0 };
        const asked = shot(10);
        const executed = sample(level, asked);

        // a soft shot without side spin: aimSigma × (1 + aimPerPower × 0.1)
        expect(deviation(executed.map(each => angleOff(asked, each)))).toBeCloseTo(level.aimSigma * (1 + level.aimPerPower * 0.1), 1);
        expect(deviation(executed.map(each => each.power / 10 - 1))).toBeCloseTo(level.powerSigma, 2);
        // the spin stays on the cue ball (|spin| ≤ 1): a wide spread (the amateur) is cut at the edge
        const spin = deviation(executed.map(each => each.spin.forward));
        expect(spin).toBeLessThanOrEqual(level.spinSigma + 0.02);
        expect(spin).toBeGreaterThan(level.spinSigma * 0.8);
        // the distance to the aimed point stays the same: only the direction turns
        expect(Math.hypot(executed[0].aimAt.x - CUE.x, executed[0].aimAt.y - CUE.y)).toBeCloseTo(100, 9);
    });

    it('errs more on a strong shot and with side spin', () => {
        const level = { ...CLAUDE_LEVELS.club, blunderRate: 0 };
        const soft = deviation(sample(level, shot(10)).map(each => angleOff(shot(10), each)));
        const strong = deviation(sample(level, shot(100)).map(each => angleOff(shot(100), each)));
        const side = deviation(sample(level, shot(10, 0.8)).map(each => angleOff(shot(10, 0.8), each)));

        expect(strong / soft).toBeCloseTo((1 + level.aimPerPower) / (1 + level.aimPerPower * 0.1), 1);
        expect(side / soft).toBeCloseTo(1.8, 1);
    });

    it('a hard shot spoils the aim of a weaker player more', () => {
        const spoiled = (['amateur', 'club', 'pro', 'master'] as const).map((id) => {
            const level = { ...CLAUDE_LEVELS[id], blunderRate: 0 };
            const spread = (power: number) => deviation(sample(level, shot(power)).map(each => angleOff(shot(power), each)));
            return spread(100) / spread(10);
        });
        expect(spoiled).toEqual([...spoiled].sort((a, b) => b - a));
        expect(spoiled[0]).toBeCloseTo(6 / 1.5, 1);
        expect(spoiled[2]).toBeCloseTo(1.3 / 1.03, 1);
    });

    it.each([['amateur', 1 / 10], ['club', 1 / 25], ['pro', 1 / 100]] as const)('%s: now and then a clear miss, about %f of the shots', (id, rate) => {
        const level = CLAUDE_LEVELS[id];
        expect(level.blunderRate).toBeCloseTo(rate, 9);
        const asked = shot(10);
        const executed = sample(level, asked, 20000);
        // far outside of the everyday error: more than 5 of its sigmas
        const clear = executed.filter(each => Math.abs(angleOff(asked, each)) > 5 * level.aimSigma * (1 + level.aimPerPower * 0.1)).length / executed.length;

        expect(clear).toBeGreaterThan(rate * 0.6);
        expect(clear).toBeLessThan(rate * 1.2);
    });

    it('Efren never misses', () => {
        expect(CLAUDE_LEVELS.efren.blunderRate).toBe(0);
    });

    it('tries the cue before a shot more often at a lower level and before a harder shot; never before an easy one', () => {
        const average = (id: keyof typeof CLAUDE_LEVELS, difficulty: number): number => {
            const random = seededRandom(5);
            let sum = 0;
            for (let i = 0; i < 4000; i++) {
                sum += rehearsals(CLAUDE_LEVELS[id], difficulty, random);
            }
            return sum / 4000;
        };

        expect(average('amateur', 0)).toBe(0);
        expect(average('pro', 0)).toBe(0);
        // an amateur nearly always tries before a medium shot, a pro rarely
        expect(average('amateur', 0.5)).toBeGreaterThan(0.8);
        expect(average('pro', 0.5)).toBeLessThan(0.35);
        // before a very hard shot both, the amateur more
        expect(average('pro', 1)).toBeGreaterThan(1);
        expect(average('amateur', 1)).toBeGreaterThan(average('club', 1));
        expect(average('club', 1)).toBeGreaterThan(average('pro', 1));
        expect(average('pro', 1)).toBeGreaterThan(average('efren', 1));
    });

    it('keeps the spin in the circle and the power in 0 – 100', () => {
        const executed = sample(CLAUDE_LEVELS.amateur, { aimAt: { x: 50, y: 65 }, power: 100, spin: { forward: 0.8, side: 0.6 } });

        expect(executed.every(each => each.spin.forward ** 2 + each.spin.side ** 2 <= 1 + 1e-9)).toBe(true);
        expect(executed.every(each => each.power > 0 && each.power <= 100)).toBe(true);
    });
});
