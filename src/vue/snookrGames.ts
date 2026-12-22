import type { RouteLocationRaw } from 'vue-router';
import { BASE_TABLE_SIZE, TABLE_LABELS, TABLE_SIZES } from '../classes/snookrTableSize';
import type { SnookrUiGame } from './SnookrUiGameList';

export { TABLE_LABELS, TABLE_SIZES };
export const DEFAULT_TABLE = BASE_TABLE_SIZE;

export type Discipline = 'snooker' | 'pool';

export const GAMES: Record<Discipline, SnookrUiGame[]> = {
    snooker: [
        { id: 'regular', name: 'Snooker', description: 'Bile i stół w proporcjach prawdziwego snookera' },
        { id: 'arcade', name: 'Arcade', description: '10 czerwonych, duże bile, dłużej się toczą' },
        { id: 'funky', name: 'Funky', description: 'Ogromne łuzy narożne, 10 czerwonych' },
        { id: 'black', name: 'Czarna bila', description: 'Tylko biała i czarna, pojedynek na jedną bilę' },
    ],
    // not implemented yet: shown as "coming soon"
    pool: [
        { id: '8ball', name: '8-ball', description: 'Pełne kontra połówki, na koniec ósemka' },
        { id: '9ball', name: '9-ball', description: 'Najpierw zawsze najniższa, wygrywa dziewiątka' },
        { id: '10ball', name: '10-ball', description: 'Jak 9-ball, ale z zapowiadaniem uderzeń' },
        { id: '10ball-ne', name: 'No early ten', description: '10-ball: wcześnie wbita dziesiątka wraca na stół' },
        { id: 'onepocket', name: 'One pocket', description: 'Każdy gracz wbija tylko do swojej łuzy' },
        { id: 'bank', name: 'Bank pool', description: 'Liczą się tylko bile wbite od bandy' },
        { id: 'straight', name: 'Straight pool', description: '14.1: każda bila to punkt, gra do 100' },
    ],
};

export const AVAILABLE: Record<Discipline, boolean> = { snooker: true, pool: false };

/** Numbers of reds to choose from (15 is the full frame, 6 is six-red snooker) */
export const RED_COUNTS = [15, 10, 6];
export const DEFAULT_REDS = 15;

/** Games with the choice of the number of reds (the other games have it fixed in their configuration) */
const GAMES_WITH_REDS_OPTION = ['regular'];

export function hasRedsOption(game: string): boolean {
    return GAMES_WITH_REDS_OPTION.includes(game);
}

/** Games with the choice of the table size (the other games have their table fixed in the configuration) */
const GAMES_WITH_TABLE_OPTION = ['regular', 'black'];

export function hasTableOption(game: string): boolean {
    return GAMES_WITH_TABLE_OPTION.includes(game);
}

/**
 * The table the game is played on: the requested one when the game allows the choice and it is one of TABLE_SIZES,
 * otherwise the default (12 ft).
 */
export function normalizeTable(game: string, table: unknown): string {
    const value = String(table);
    return hasTableOption(game) && TABLE_SIZES.includes(value) ? value : DEFAULT_TABLE;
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
 * Address of a game, e.g. /game/snooker/regular or /game/snooker/regular?reds=6&table=10 (see router.ts).
 */
export function gameLocation(discipline: string, game: string, reds: number = DEFAULT_REDS, table: string = DEFAULT_TABLE): RouteLocationRaw {
    const query: Record<string, string> = {};
    if (hasRedsOption(game) && reds !== DEFAULT_REDS) {
        query.reds = String(reds);
    }
    if (hasTableOption(game) && table !== DEFAULT_TABLE) {
        query.table = table;
    }
    return { name: 'game', params: { discipline, game }, query };
}

/**
 * Whether the game can be played (pool games are not implemented yet).
 */
export function isPlayable(discipline: string, gameId: string): boolean {
    return discipline in GAMES
        && AVAILABLE[discipline as Discipline]
        && GAMES[discipline as Discipline].some(game => game.id === gameId);
}
