import { describe, expect, it } from 'vitest';
import { HUMAN } from '../players/seats';
import { texts } from '../texts/i18n';
import { LAST_GAME_STORAGE_KEY, loadLastGame, saveLastGame } from './lastGame';

function memory(initial: Record<string, string> = {}) {
    const items: Record<string, string> = { ...initial };
    return { items, getItem: (key: string) => items[key] ?? null, setItem: (key: string, value: string) => void (items[key] = value) };
}

describe('the last match started (SNKR-114)', () => {
    it('remembers the game and its options, and gives them back', () => {
        const storage = memory();
        saveLastGame('9ball', ['Jacek', 'Efren'], 5, 15, '9', 'kitchen', false, [HUMAN, { kind: 'claude', level: 'club' }], 'winner', storage);

        expect(loadLastGame(storage)).toEqual({
            discipline: 'pool', game: '9ball', raceTo: 5, reds: 15, table: '9', rules: 'kitchen', clock: false,
            names: ['Jacek', 'Efren'], seats: [HUMAN, { kind: 'claude', level: 'club' }], breaks: 'winner',
        });
    });

    it('does not remember the default names: they follow the seat and the language', () => {
        const storage = memory();
        const { ui } = texts('pl');
        saveLastGame('regular', [ui.defaultPlayerNames[0], texts('en').ui.claude.name(null)], 4, 6, '12', '', false, [HUMAN, { kind: 'claude', level: 'pro' }], 'alternate', storage);

        expect(loadLastGame(storage)).toMatchObject({ discipline: 'snooker', game: 'regular', reds: 6, names: [null, null] });
    });

    it('gives nothing for nothing remembered, another version, broken JSON or a game that cannot be played', () => {
        expect(loadLastGame(memory())).toBeNull();
        expect(loadLastGame(memory({ [LAST_GAME_STORAGE_KEY]: '{' }))).toBeNull();
        expect(loadLastGame(memory({ [LAST_GAME_STORAGE_KEY]: JSON.stringify({ version: 2, discipline: 'pool', game: '9ball' }) }))).toBeNull();
        expect(loadLastGame(memory({ [LAST_GAME_STORAGE_KEY]: JSON.stringify({ version: 1, discipline: 'pool', game: 'snookball' }) }))).toBeNull();
        // the game is of the other discipline
        expect(loadLastGame(memory({ [LAST_GAME_STORAGE_KEY]: JSON.stringify({ version: 1, discipline: 'snooker', game: '9ball' }) }))).toBeNull();
    });

    it('takes the defaults for the options that do not fit (any more)', () => {
        const storage = memory({
            [LAST_GAME_STORAGE_KEY]: JSON.stringify({ version: 1, discipline: 'pool', game: '9ball', raceTo: 40, reds: 7, table: '15', rules: 'gone', clock: 'yes', names: [' ', 3], seats: ['claude:god', 'claude:pro'] }),
        });

        expect(loadLastGame(storage)).toMatchObject({ game: '9ball', raceTo: null, reds: 15, names: [null, null], seats: [HUMAN, { kind: 'claude', level: 'pro' }] });
        const last = loadLastGame(storage)!;
        // the rules, the table and the clock of the variant by default
        expect(last.rules).not.toBe('gone');
        expect(last.table).not.toBe('15');
        expect(typeof last.clock).toBe('boolean');
    });

    it('remembers nothing of a game that cannot be played', () => {
        const storage = memory();
        saveLastGame('snookball', ['A', 'B'], 3, 15, '12', '', false, [HUMAN, HUMAN], 'alternate', storage);

        expect(storage.items).toEqual({});
    });
});
