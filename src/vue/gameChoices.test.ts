import { beforeEach, describe, expect, it } from 'vitest';
import { getPoolVariant, nineBallRules, POOL_GAMES } from '../table/poolGames';
import { LOCALES, setLocale, texts } from '../texts/i18n';
import { GAMES, isPlayable, normalizeClock, normalizeRules, normalizeTable } from '../table/disciplines';
import { clockOptions, gameLocation, rulesChoices, rulesOptions, tableOptions } from './gameChoices';

beforeEach(() => setLocale('pl'));

describe('games and their addresses', () => {
    it('every game and every variant of the rules has its texts in every language', () => {
        LOCALES.forEach(locale => {
            const { games, variants } = texts(locale).ui;
            [...GAMES.snooker, ...GAMES.pool].forEach(game => expect(games[game.id], `${locale}: ${game.id}`).toBeDefined());
            Object.entries(POOL_GAMES).forEach(([game, gameVariants]) => gameVariants.filter(variant => !variant.nineBall).forEach(variant => {
                expect(variants[`${game}.${variant.id}`], `${locale}: ${game}.${variant.id}`).toBeDefined();
            }));
        });
        setLocale('en');
        expect(rulesOptions('bank').map(option => option.label)).toEqual(['9 balls · to 5', '15 balls · to 8']);
        expect(tableOptions('regular').map(option => option.label)).toEqual(['12 ft', '9 ft', '9 ft, pool balls']);
    });

    it('all the pool games are playable', () => {
        ['8ball', 'heyball', '9ball', '10ball', 'onepocket', 'bank', 'straight'].forEach(game => expect(isPlayable('pool', game)).toBe(true));
        expect(isPlayable('pool', 'snake')).toBe(false);
        expect(isPlayable('snooker', 'regular')).toBe(true);
    });

    // WPA 13.2: the short rack (nine balls, to five) by default, the full rack (fifteen, to eight)
    it('bank pool has the short and the full rack', () => {
        expect(rulesOptions('bank').map(option => option.value)).toEqual(['short', 'full']);
        expect(getPoolVariant('bank', '')).toMatchObject({ id: 'short', defaultTable: '9' });
    });

    it('8-ball has the WPA, International, Blackball and English rules, WPA by default', () => {
        expect(rulesOptions('8ball').map(option => option.value)).toEqual(['wpa', 'wepf', 'blackball', 'english']);
        expect(rulesOptions('regular')).toEqual([]);
        expect(normalizeRules('8ball', 'english')).toBe('english');
        expect(normalizeRules('8ball', 'nonsense')).toBe('wpa');
        expect(normalizeRules('regular', 'english')).toBe('');
    });

    // WPA 2.1 tables for WPA, the 7 ft English table for WEPF, Blackball and English (red and yellow balls in the last two)
    it('each variant has its table, rack and balls', () => {
        expect(getPoolVariant('8ball', 'wpa')).toMatchObject({ defaultTable: '9', skin: 'numbered' });
        expect(getPoolVariant('8ball', 'wepf')).toMatchObject({ defaultTable: '7e', skin: 'numbered' });
        expect(getPoolVariant('8ball', 'blackball')).toMatchObject({ defaultTable: '7e', skin: 'redYellow' });
        expect(getPoolVariant('8ball', 'english')).toMatchObject({ defaultTable: '7e', skin: 'redYellow' });
        // IHPA 3: heyball on its own table; General Principles 14: 45 seconds, an extension of 30
        expect(getPoolVariant('heyball', '')).toMatchObject({ id: 'easybreak', defaultTable: '9h', skin: 'numbered', breakEnds: true, shotClock: { seconds: 45, extension: 30 } });
        expect(rulesOptions('heyball').map(option => option.value)).toEqual(['easybreak', 'ihpa']);
        expect(getPoolVariant('regular', '')).toBeNull();
        // 10-ball: one entry, WPA (no early ten, WPA 6.7) by default or early ten
        expect(rulesOptions('10ball').map(option => option.value)).toEqual(['wpa', 'early']);
        expect(getPoolVariant('10ball', '')).toMatchObject({ id: 'wpa', defaultTable: '9' });
    });

    // World Nineball Tour Event Rules 2026: the break box, the 9 on the foot spot (3); WPA Regulation 16: the three-ball rule
    it('the rules of 9-ball are chosen one by one, by default as the World Nineball Tour', () => {
        expect(getPoolVariant('9ball', '')).toMatchObject({ defaultTable: '9', skin: 'numbered', breakBox: true, nineBall: { breakBox: true, threeBalls: false, oneOnSpot: false } });
        expect(rulesOptions('9ball')).toEqual([]);
        expect(rulesChoices('10ball', 'wpa')).toEqual([]);
        [true, false].forEach(breakBox => [true, false].forEach(threeBalls => [true, false].forEach((oneOnSpot) => {
            const choice = { breakBox, threeBalls, oneOnSpot };
            const rules = nineBallRules(choice);
            expect(getPoolVariant('9ball', rules)!.nineBall).toEqual(choice);
            const choices = rulesChoices('9ball', rules);
            expect(choices.map(each => each.tabs.find(tab => tab.value === rules)!.label)).toEqual([breakBox ? 'Tak' : 'Nie', threeBalls ? 'Tak' : 'Nie', oneOnSpot ? '1' : '9']);
            // the other option of a choice changes only this choice
            const other = choices[1].tabs.find(tab => tab.value !== rules)!.value;
            expect(getPoolVariant('9ball', other)!.nineBall).toEqual({ ...choice, threeBalls: !threeBalls });
        })));
        // the addresses and the records from before
        expect(getPoolVariant('9ball', 'wpa')!.nineBall).toEqual({ breakBox: false, threeBalls: false, oneOnSpot: false });
    });

    it('pool games are played on pool tables', () => {
        expect(tableOptions('8ball').map(option => option.value)).toEqual(['9', '7', '7e', '9h']);
        expect(normalizeTable('8ball', '7', 'english')).toBe('7');
        expect(normalizeTable('8ball', '12', 'english')).toBe('7e');
        expect(normalizeTable('8ball', undefined, 'wpa')).toBe('9');
        expect(normalizeTable('regular', '7e')).toBe('12');
    });

    // WEPF 6j: International 8-ball is played with 45 seconds a shot; the other pool games may be (30 s), snooker not
    it('the shot clock can be chosen in pool, International 8-ball has it by default', () => {
        expect(getPoolVariant('8ball', 'wepf')).toMatchObject({ shotClock: { seconds: 45, extension: 15 }, clockByDefault: true });
        expect(getPoolVariant('9ball', '')).toMatchObject({ shotClock: { seconds: 30, extension: 30 } });
        expect(clockOptions('8ball', 'wepf').map(option => option.label)).toEqual(['Bez zegara', 'Zegar 45 s']);
        expect(clockOptions('regular', '')).toEqual([]);
        expect(normalizeClock('8ball', 'wepf', undefined)).toBe(true);
        expect(normalizeClock('8ball', 'wepf', '0')).toBe(false);
        expect(normalizeClock('9ball', 'box', undefined)).toBe(false);
        expect(normalizeClock('9ball', 'box', '1')).toBe(true);
        expect(normalizeClock('regular', '', '1')).toBe(false);
        expect(gameLocation('pool', '9ball', 15, '9', 'box', true)).toEqual(expect.objectContaining({ query: { clock: '1' } }));
        expect(gameLocation('pool', '9ball', 15, '9', 'kitchen')).toMatchObject({ query: { rules: 'kitchen' } });
        expect(gameLocation('pool', '8ball', 15, '7e', 'wepf', true)).toMatchObject({ query: { rules: 'wepf' } });
        expect(gameLocation('pool', '8ball', 15, '7e', 'wepf', false)).toMatchObject({ query: { rules: 'wepf', clock: '0' } });
    });

    it('the address leaves the defaults out', () => {
        expect(gameLocation('pool', '8ball', 15, '9', 'wpa')).toMatchObject({ query: {} });
        expect(gameLocation('pool', '8ball', 15, '7e', 'english')).toMatchObject({ query: { rules: 'english' } });
        expect(gameLocation('pool', '8ball', 15, '9', 'english')).toMatchObject({ query: { rules: 'english', table: '9' } });
        expect(gameLocation('snooker', 'regular', 6, '9')).toMatchObject({ query: { reds: '6', table: '9' } });
    });
});
