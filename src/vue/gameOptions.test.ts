import { describe, expect, it } from 'vitest';
import { GAME_OPTIONS_STORAGE_KEY, loadGameOptions, saveGameOptions } from './gameOptions';
import { tableAppearance } from './snookrGames';

function memory(initial: Record<string, string> = {}) {
    const items: Record<string, string> = { ...initial };
    return { items, getItem: (key: string) => items[key] ?? null, setItem: (key: string, value: string) => void (items[key] = value) };
}

describe('the options of each game as last played (the start dialog, SNKR-75)', () => {
    it('keeps the options of every game apart', () => {
        const storage = memory();
        saveGameOptions('9ball', { reds: 15, table: '7', rules: 'kitchen', clock: true, breaks: 'winner' }, storage);
        saveGameOptions('regular', { reds: 6, table: '9', rules: '', clock: false, breaks: 'alternate' }, storage);

        expect(loadGameOptions('9ball', storage)).toEqual({ reds: 15, table: '7', rules: 'kitchen', clock: true, breaks: 'winner', look: 'classic', cloth: 'green' });
        expect(loadGameOptions('regular', storage)).toMatchObject({ reds: 6, table: '9', breaks: 'alternate' });
    });

    it('9-ball remembered as WPA, its default before the break box (SNKR-122): the default of now', () => {
        const storage = memory();
        saveGameOptions('9ball', { rules: 'wpa' }, storage);
        expect(loadGameOptions('9ball', storage).rules).toBe('box');
    });

    it('the look of the table (SNKR-30) is saved apart from the other options and kept when they are saved', () => {
        const storage = memory();
        saveGameOptions('9ball', { look: 'walnut', cloth: 'blue' }, storage);
        saveGameOptions('9ball', { reds: 15, table: '9', rules: 'wpa', clock: false, breaks: 'alternate' }, storage);
        expect(loadGameOptions('9ball', storage)).toMatchObject({ table: '9', look: 'walnut', cloth: 'blue' });
        // no cloth saved: the one of the look; an unknown look: the classic one
        saveGameOptions('8ball', { look: 'steel' }, storage);
        expect(loadGameOptions('8ball', storage)).toMatchObject({ look: 'steel', cloth: 'electric' });
        saveGameOptions('10ball', { look: 'marble' as never }, storage);
        expect(loadGameOptions('10ball', storage)).toMatchObject({ look: 'classic', cloth: 'green' });
    });

    it('the 12 ft snooker table always looks classic; pool and the 9 ft snooker table as chosen', () => {
        const chosen = { look: 'oak' as const, cloth: 'burgundy' as const };
        expect(tableAppearance('regular', '12', chosen)).toEqual({ look: 'classic', cloth: 'green' });
        expect(tableAppearance('funky', '9', chosen)).toEqual({ look: 'classic', cloth: 'green' });
        expect(tableAppearance('regular', '9', chosen)).toEqual(chosen);
        expect(tableAppearance('9ball', '7e', chosen)).toEqual(chosen);
    });

    it('a game never played, broken JSON or options that do not fit: the defaults of the game', () => {
        expect(loadGameOptions('regular', memory())).toMatchObject({ reds: 15, table: '12', rules: '', breaks: 'alternate' });
        expect(loadGameOptions('regular', memory({ [GAME_OPTIONS_STORAGE_KEY]: '{' }))).toMatchObject({ reds: 15, breaks: 'alternate' });
        const odd = memory({ [GAME_OPTIONS_STORAGE_KEY]: JSON.stringify({ regular: { reds: 4, table: '99', breaks: 'loser' } }) });
        expect(loadGameOptions('regular', odd)).toMatchObject({ reds: 15, table: '12', breaks: 'alternate' });
    });
});
