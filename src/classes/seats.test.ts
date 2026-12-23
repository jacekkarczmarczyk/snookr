import { describe, expect, it } from 'vitest';
import { HUMAN, isClaudeSeat, parseSeat, sameSeats, seatParam } from './seats';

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
