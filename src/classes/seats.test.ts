import { describe, expect, it } from 'vitest';
import { HUMAN, isClaudeSeat, parseSeat, sameSeats, seatParam } from './seats';

describe('the seats of the players', () => {
    it('reads Claude with a level from the address, anything else is a human', () => {
        expect(parseSeat('claude:pro')).toEqual({ kind: 'claude', level: 'pro' });
        expect(parseSeat('claude:efren')).toEqual({ kind: 'claude', level: 'efren' });
        expect(parseSeat('human')).toEqual(HUMAN);
        expect(parseSeat('claude')).toEqual(HUMAN);
        expect(parseSeat('claude:god')).toEqual(HUMAN);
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
