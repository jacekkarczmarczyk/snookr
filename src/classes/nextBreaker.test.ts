import { describe, expect, it } from 'vitest';
import { gameLocation, normalizeBreaks } from '../vue/snookrGames';
import { nextBreaker } from './SnookrController';

describe('who breaks the next frame (SNKR-75)', () => {
    it('alternate breaks: the other player than this time, whoever won', () => {
        expect(nextBreaker('alternate', 0, 0)).toBe(1);
        expect(nextBreaker('alternate', 0, 1)).toBe(1);
        expect(nextBreaker('alternate', 1, 1)).toBe(0);
    });

    it('winner breaks: the winner of the frame, whoever broke it', () => {
        expect(nextBreaker('winner', 0, 0)).toBe(0);
        expect(nextBreaker('winner', 0, 1)).toBe(1);
        expect(nextBreaker('winner', 1, 0)).toBe(0);
    });

    it('is in the address only when the winner breaks', () => {
        expect(gameLocation('pool', '9ball', 15, undefined, '', undefined, undefined, 'winner')).toMatchObject({ query: { breaks: 'winner' } });
        expect(gameLocation('pool', '9ball')).toMatchObject({ query: {} });
        expect(normalizeBreaks('winner')).toBe('winner');
        expect(normalizeBreaks('nonsense')).toBe('alternate');
        expect(normalizeBreaks(undefined)).toBe('alternate');
    });
});
