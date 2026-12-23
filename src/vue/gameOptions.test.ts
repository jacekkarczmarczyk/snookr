import { describe, expect, it } from 'vitest';
import { GAME_OPTIONS_STORAGE_KEY, loadGameOptions, saveGameOptions } from './gameOptions';

function memory(initial: Record<string, string> = {}) {
    const items: Record<string, string> = { ...initial };
    return { items, getItem: (key: string) => items[key] ?? null, setItem: (key: string, value: string) => void (items[key] = value) };
}

describe('the options of each game as last played (the start dialog, SNKR-75)', () => {
    it('keeps the options of every game apart', () => {
        const storage = memory();
        saveGameOptions('9ball', { reds: 15, table: '7', rules: 'wpa', clock: true, breaks: 'winner' }, storage);
        saveGameOptions('regular', { reds: 6, table: '9', rules: '', clock: false, breaks: 'alternate' }, storage);

        expect(loadGameOptions('9ball', storage)).toEqual({ reds: 15, table: '7', rules: 'wpa', clock: true, breaks: 'winner' });
        expect(loadGameOptions('regular', storage)).toMatchObject({ reds: 6, table: '9', breaks: 'alternate' });
    });

    it('a game never played, broken JSON or options that do not fit: the defaults of the game', () => {
        expect(loadGameOptions('regular', memory())).toMatchObject({ reds: 15, table: '12', rules: '', breaks: 'alternate' });
        expect(loadGameOptions('regular', memory({ [GAME_OPTIONS_STORAGE_KEY]: '{' }))).toMatchObject({ reds: 15, breaks: 'alternate' });
        const odd = memory({ [GAME_OPTIONS_STORAGE_KEY]: JSON.stringify({ regular: { reds: 4, table: '99', breaks: 'loser' } }) });
        expect(loadGameOptions('regular', odd)).toMatchObject({ reds: 15, table: '12', breaks: 'alternate' });
    });
});
