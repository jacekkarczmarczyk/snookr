import type { RouteLocationRaw } from 'vue-router';
import { getPoolVariant, isPoolGame, POOL_GAMES } from '../classes/snookrPoolGames';
import { isPoolTableSize, POOL_TABLE_LABELS, POOL_TABLE_SIZES } from '../classes/snookrPoolTable';
import { BASE_TABLE_SIZE, TABLE_LABELS, TABLE_SIZES } from '../classes/snookrTableSize';
import type { SnookrUiGame } from './SnookrUiGameList';

export const DEFAULT_TABLE = BASE_TABLE_SIZE;

export type Discipline = 'snooker' | 'pool';

export const GAMES: Record<Discipline, SnookrUiGame[]> = {
    snooker: [
        { id: 'regular', name: 'Snooker', description: 'Bile i stół w proporcjach prawdziwego snookera' },
        { id: 'arcade', name: 'Arcade', description: '10 czerwonych, duże bile, dłużej się toczą' },
        { id: 'funky', name: 'Funky', description: 'Ogromne łuzy narożne, 10 czerwonych' },
        { id: 'black', name: 'Czarna bila', description: 'Tylko biała i czarna, pojedynek na jedną bilę' },
    ],
    // soon: not implemented yet, shown as "coming soon"
    pool: [
        { id: '8ball', name: '8-ball', description: 'Pełne kontra połówki, na koniec ósemka' },
        { id: '9ball', name: '9-ball', description: 'Najpierw zawsze najniższa, wygrywa dziewiątka', soon: true },
        { id: '10ball', name: '10-ball', description: 'Jak 9-ball, ale z zapowiadaniem uderzeń', soon: true },
        { id: '10ball-ne', name: 'No early ten', description: '10-ball: wcześnie wbita dziesiątka wraca na stół', soon: true },
        { id: 'onepocket', name: 'One pocket', description: 'Każdy gracz wbija tylko do swojej łuzy', soon: true },
        { id: 'bank', name: 'Bank pool', description: 'Liczą się tylko bile wbite od bandy', soon: true },
        { id: 'straight', name: 'Straight pool', description: '14.1: każda bila to punkt, gra do 100', soon: true },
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
 * The tables the game can be played on, with their labels.
 */
export function tableOptions(game: string): { value: string; label: string }[] {
    return isPoolGame(game)
        ? POOL_TABLE_SIZES.map(size => ({ value: size, label: POOL_TABLE_LABELS[size] }))
        : TABLE_SIZES.map(size => ({ value: size, label: TABLE_LABELS[size] }));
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
 * Variants of the rules of the game to choose from (e.g. 8-ball: WPA, International, English); empty when there is
 * no choice.
 */
export function rulesOptions(game: string): { value: string; label: string }[] {
    const variants = POOL_GAMES[game] ?? [];
    return variants.length > 1 ? variants.map(variant => ({ value: variant.id, label: variant.label })) : [];
}

/**
 * The variant of the rules: the requested one when the game has it, otherwise the default one ('' for games
 * without variants).
 */
export function normalizeRules(game: string, rules: unknown): string {
    return getPoolVariant(game, String(rules))?.id ?? '';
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
 * Address of a game, e.g. /game/snooker/regular, /game/snooker/regular?reds=6&table=10 or
 * /game/pool/8ball?rules=english (see router.ts); the defaults are left out.
 */
export function gameLocation(discipline: string, game: string, reds: number = DEFAULT_REDS, table?: string, rules = ''): RouteLocationRaw {
    const query: Record<string, string> = {};
    const variant = normalizeRules(game, rules);
    if (hasRedsOption(game) && reds !== DEFAULT_REDS) {
        query.reds = String(reds);
    }
    if (rulesOptions(game).length && variant !== normalizeRules(game, '')) {
        query.rules = variant;
    }
    if (table !== undefined && hasTableOption(game) && table !== defaultTable(game, variant)) {
        query.table = table;
    }
    return { name: 'game', params: { discipline, game }, query };
}

/**
 * Whether the game can be played (the games marked "soon" are not implemented yet).
 */
export function isPlayable(discipline: string, gameId: string): boolean {
    return discipline in GAMES
        && AVAILABLE[discipline as Discipline]
        && GAMES[discipline as Discipline].some(game => game.id === gameId && !game.soon);
}
