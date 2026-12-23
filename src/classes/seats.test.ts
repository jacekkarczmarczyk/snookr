import { describe, expect, it } from 'vitest';
import { spinDotBlur } from './humanAccuracy';
import { HUMAN, isClaudeSeat, parseSeat, sameSeats, seatParam, seatSpinDotBlur } from './seats';

describe('the dot of the spin while aiming', () => {
    it('is blurred by the error of the spin of Claude, the amateur the most, Efren not at all (SNKR-136)', () => {
        const [amateur, club, pro, master, efren] = (['amateur', 'club', 'pro', 'master', 'efren'] as const).map(level => seatSpinDotBlur({ kind: 'claude', level }));
        expect(amateur).toBeGreaterThan(club);
        expect(club).toBeGreaterThan(pro);
        expect(pro).toBeGreaterThan(master);
        expect(master).toBeGreaterThan(0);
        expect(efren).toBe(0);
        // as the human players of the same names
        expect(amateur).toBe(spinDotBlur('amateur'));
        expect(club).toBeCloseTo(spinDotBlur('club'), 0);
        expect(pro).toBeCloseTo(spinDotBlur('pro'), 0);
    });

    it('goes by the own traits of Claude and by the hand of a human', () => {
        const traits = { accuracy: 50, touch: 100, eye: 50, head: 50, courage: 50 };
        expect(seatSpinDotBlur({ kind: 'claude', level: 'amateur', traits })).toBe(0);
        expect(seatSpinDotBlur({ kind: 'human', accuracy: 'club' })).toBe(spinDotBlur('club'));
        expect(seatSpinDotBlur(HUMAN)).toBe(0);
    });
});

describe('the seats of the players', () => {
    it('reads Claude with a level from the address, anything else is a human', () => {
        expect(parseSeat('claude:pro')).toEqual({ kind: 'claude', level: 'pro' });
        expect(parseSeat('claude:efren')).toEqual({ kind: 'claude', level: 'efren' });
        expect(parseSeat('human')).toEqual(HUMAN);
        expect(parseSeat('claude')).toEqual(HUMAN);
        expect(parseSeat('claude:god')).toEqual(HUMAN);
        // the own traits (SNKR-142)
        const own = { kind: 'claude', level: 'club', traits: { accuracy: 90, touch: 10, eye: 50, head: 20, courage: 100 } } as const;
        expect(parseSeat('claude:club:90-10-50-20-100')).toEqual(own);
        expect(seatParam(own)).toBe('claude:club:90-10-50-20-100');
        expect(parseSeat('claude:club:90-10')).toEqual(HUMAN);
        expect(parseSeat('claude:club:90-10-50-20-100:1')).toEqual(HUMAN);
        expect(sameSeats([own], [{ kind: 'claude', level: 'club' }])).toBe(false);
        expect(parseSeat(undefined)).toEqual(HUMAN);
        expect(parseSeat(['claude:pro'])).toEqual(HUMAN);
    });

    it('writes Claude to the address and leaves a human out', () => {
        expect(seatParam({ kind: 'claude', level: 'club' })).toBe('claude:club');
        expect(seatParam(HUMAN)).toBeUndefined();
        expect(parseSeat(seatParam({ kind: 'claude', level: 'amateur' }))).toEqual({ kind: 'claude', level: 'amateur' });
    });

    it('tells Claude and compares the seats', () => {
        expect(isClaudeSeat({ kind: 'claude', level: 'club' })).toBe(true);
        expect(isClaudeSeat(HUMAN)).toBe(false);
        expect(isClaudeSeat(undefined)).toBe(false);
        expect(sameSeats([HUMAN, { kind: 'claude', level: 'pro' }], [{ kind: 'human' }, { kind: 'claude', level: 'pro' }])).toBe(true);
        expect(sameSeats([HUMAN, { kind: 'claude', level: 'pro' }], [HUMAN, { kind: 'claude', level: 'club' }])).toBe(false);
    });
});
