import { describe, expect, it } from 'vitest';
import { ghostBlur, strokeMiss } from './humanAccuracy';
import { getStrokeDeviation, getStrokeSpeed } from '../match/cueStroke';
import { HUMAN, parseSeat, seatAccuracy, seatParam } from './seats';

describe('the hand of a human (SNKR-36)', () => {
    it('a straight stroke hits where aimed: the spin and the power as set, at every level', () => {
        for (const accuracy of ['pro', 'club', 'amateur'] as const) {
            expect(strokeMiss(0, 0.4, -0.2, accuracy, 1)).toEqual({ forward: 0.4, side: -0.2, powerFactor: 1 });
        }
    });

    it('a crooked stroke moves the tip to that side, more the more crooked and the weaker the level, with less power', () => {
        const five = Math.tan(5 * Math.PI / 180);
        const pro = strokeMiss(five, 0, 0, 'pro', 0.5);
        const club = strokeMiss(five, 0, 0, 'club', 0.5);
        const amateur = strokeMiss(five, 0, 0, 'amateur', 0.5);
        expect(pro.side).toBeCloseTo(0.052, 3);
        expect(club.side).toBeGreaterThan(pro.side);
        expect(amateur.side).toBeGreaterThan(club.side);
        // twice as crooked, twice as far
        expect(strokeMiss(2 * five, 0, 0, 'club', 0.5).side).toBeCloseTo(2 * club.side, 6);
        // to the left: the left side
        expect(strokeMiss(-five, 0, 0, 'club', 0.5).side).toBeCloseTo(-club.side, 6);
        expect(amateur.powerFactor).toBeLessThan(club.powerFactor);
        expect(club.powerFactor).toBeLessThan(1);
    });

    it('the same crooked stroke spoils a hard shot more than a soft one', () => {
        const shift = (power: number) => strokeMiss(0.1, 0, 0, 'club', power).side;
        expect(shift(1)).toBeCloseTo(1.5 * shift(0.5), 6);
        expect(shift(0)).toBeCloseTo(0.5 * shift(0.5), 6);
        // no more than at the strongest shot
        expect(shift(3)).toBe(shift(1));
    });

    it('the tip stays on the ball; an exact hand (no level) is never off', () => {
        const miss = strokeMiss(1, 0.9, 0.4, 'amateur', 0.5);
        expect(Math.hypot(miss.forward, miss.side)).toBeCloseTo(1, 6);
        expect(strokeMiss(1, 0.2, 0.1, undefined, 1)).toEqual({ forward: 0.2, side: 0.1, powerFactor: 1 });
    });

    it('the ghost ball of a weaker hand is more blurred (SNKR-85)', () => {
        expect(ghostBlur(undefined)).toBe(0);
        expect(ghostBlur('pro')).toBeGreaterThan(0);
        expect(ghostBlur('amateur')).toBeGreaterThan(ghostBlur('club'));
        expect(ghostBlur('club')).toBeGreaterThan(ghostBlur('pro'));
    });
});

describe('how crooked the end of the stroke is', () => {
    it('the move to the side per the move forward, over the same end of the stroke as the speed', () => {
        // pulled back (down), then pushed up and 1 px to the right every 4 px forward
        const samples = [
            { time: 0, x: 100, y: 100 }, { time: 10, x: 100, y: 120 },
            { time: 20, x: 101, y: 116 }, { time: 30, x: 102, y: 112 }, { time: 40, x: 103, y: 108 },
        ];
        expect(getStrokeDeviation(samples)).toBeCloseTo(0.25, 6);
        expect(getStrokeSpeed(samples)).toBeCloseTo(0.4, 6);
        expect(getStrokeDeviation([{ time: 0, x: 0, y: 10 }, { time: 10, x: 0, y: 0 }])).toBe(0);
        expect(getStrokeDeviation([{ time: 0, x: 0, y: 0 }])).toBe(0);
    });
});

describe('the seat of a human with the accuracy of the hand', () => {
    it('is in the address (human:club); an exact human is left out', () => {
        expect(parseSeat('human:club')).toEqual({ kind: 'human', accuracy: 'club' });
        expect(seatParam({ kind: 'human', accuracy: 'amateur' })).toBe('human:amateur');
        expect(seatParam(HUMAN)).toBeUndefined();
        expect(parseSeat('human:god')).toBe(HUMAN);
        expect(parseSeat('claude:pro')).toEqual({ kind: 'claude', level: 'pro' });
        expect(seatAccuracy({ kind: 'human', accuracy: 'pro' })).toBe('pro');
        expect(seatAccuracy({ kind: 'claude', level: 'amateur' })).toBeUndefined();
    });
});
