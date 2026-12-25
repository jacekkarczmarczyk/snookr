import { getPoolVariant, isPoolGame } from './snookrPoolGames';
import { isPoolTableSize } from './snookrPoolTable';
import { BASE_TABLE_SIZE, TABLE_SIZES } from './snookrTableSize';

export const DEFAULT_TABLE = BASE_TABLE_SIZE;

export type Discipline = 'snooker' | 'pool';

/** The games by id; the names and the descriptions are in the texts (games) */
export const GAMES: Record<Discipline, { id: string; soon?: boolean }[]> = {
    snooker: [
        { id: 'regular' },
        { id: 'arcade' },
        { id: 'funky' },
        { id: 'black' },
        { id: 'shootout' },
    ],
    // soon: not implemented yet, shown as "coming soon"
    pool: [
        { id: '8ball' },
        { id: 'heyball' },
        { id: '9ball' },
        { id: '10ball' },
        { id: 'onepocket' },
        { id: 'bank' },
        { id: 'straight' },
    ],
};

export const AVAILABLE: Record<Discipline, boolean> = { snooker: true, pool: true };

/** Numbers of reds to choose from (15 is the full frame, 6 is six-red snooker) */
export const RED_COUNTS = [15, 10, 6];
export const DEFAULT_REDS = 15;

/** Games with the choice of the number of reds (the other games have it fixed in their configuration) */
const GAMES_WITH_REDS_OPTION = ['regular'];

export function hasRedsOption(game: string): boolean {
    return GAMES_WITH_REDS_OPTION.includes(game);
}

/** Snooker games with the choice of the table size (the other ones have their table fixed in the configuration) */
const GAMES_WITH_TABLE_OPTION = ['regular', 'black'];

/**
 * Whether the table can be chosen: some snooker games and all pool games.
 */
export function hasTableOption(game: string): boolean {
    return GAMES_WITH_TABLE_OPTION.includes(game) || isPoolGame(game);
}

/**
 * The table the game is played on by default: the one of the variant of the rules for pool, 12 ft for snooker.
 */
export function defaultTable(game: string, rules: string): string {
    return getPoolVariant(game, rules)?.defaultTable ?? DEFAULT_TABLE;
}

/**
 * The table the game is played on: the requested one when the game allows the choice and it is one of its tables,
 * otherwise the default.
 */
export function normalizeTable(game: string, table: unknown, rules = ''): string {
    const value = String(table);
    if (isPoolGame(game)) {
        return isPoolTableSize(value) ? value : defaultTable(game, rules);
    }
    return hasTableOption(game) && TABLE_SIZES.includes(value) ? value : DEFAULT_TABLE;
}

/**
 * The variant of the rules: the requested one when the game has it, otherwise the default one ('' for games
 * without variants).
 */
export function normalizeRules(game: string, rules: unknown): string {
    return getPoolVariant(game, String(rules))?.id ?? '';
}

/**
 * The variant remembered from the last match (normalizeRules). The 'wpa' of 9-ball was its default before the rules were
 * chosen one by one, not a choice: the default of now.
 */
export function normalizeSavedRules(game: string, rules: unknown): string {
    return normalizeRules(game, game === '9ball' && rules === 'wpa' ? '' : rules);
}

/**
 * Whether the match is played with the shot clock: as requested ('1' or '0') in a pool game, otherwise as the
 * variant plays it by default (WEPF 6j: with the clock).
 */
export function normalizeClock(game: string, rules: string, clock: unknown): boolean {
    const variant = getPoolVariant(game, rules);
    if (!variant) {
        return false;
    }
    return clock === '1' || clock === true ? true : clock === '0' || clock === false ? false : !!variant.clockByDefault;
}

/** Renamed games: the old address leads to the game that replaced it */
export const GAME_ALIASES: Record<string, string> = { real: 'regular' };

/**
 * The number of reds the game is played with: the requested one when the game allows the choice and the number is
 * one of RED_COUNTS, otherwise the default.
 */
export function normalizeReds(game: string, reds: unknown): number {
    const value = Number(reds);
    return hasRedsOption(game) && RED_COUNTS.includes(value) ? value : DEFAULT_REDS;
}

/**
 * Whether the game can be played (the games marked "soon" are not implemented yet).
 */
export function isPlayable(discipline: string, gameId: string): boolean {
    return discipline in GAMES
        && AVAILABLE[discipline as Discipline]
        && GAMES[discipline as Discipline].some(game => game.id === gameId && !game.soon);
}
