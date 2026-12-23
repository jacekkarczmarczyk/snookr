import type { BreakOrder } from '../classes/SnookrController';
import { normalizeBreaks, normalizeClock, normalizeReds, normalizeRules, normalizeTable } from './snookrGames';

/**
 * The options of a game as last played (the start dialog, SNKR-75): each game opens its dialog with them, so Play
 * plays as the time before. Remembered in localStorage, by the id of the game.
 */
export interface GameOptions {
    reds: number;
    table: string;
    rules: string;
    clock: boolean;
    breaks: BreakOrder;
}

export const GAME_OPTIONS_STORAGE_KEY = 'snookr.gameOptions';

type Stored = Record<string, Partial<Record<keyof GameOptions, unknown>>>;

function read(storage: Pick<Storage, 'getItem'>): Stored {
    try {
        const saved: unknown = JSON.parse(storage.getItem(GAME_OPTIONS_STORAGE_KEY) ?? '{}');
        return typeof saved === 'object' && saved !== null && !Array.isArray(saved) ? saved as Stored : {};
    } catch {
        return {};
    }
}

/**
 * The options of the game: as last played, the ones that do not fit (any more) and the ones never chosen as the game
 * plays by default (the table and the clock of its variant of the rules).
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadGameOptions(game: string, storage?: Pick<Storage, 'getItem'>): GameOptions {
    let saved: Stored = {};
    try {
        saved = read(storage ?? localStorage);
    } catch {
        // storage not available: the defaults
    }
    const value = saved[game] ?? {};
    const rules = normalizeRules(game, value.rules);
    return {
        reds: normalizeReds(game, value.reds),
        table: normalizeTable(game, value.table, rules),
        rules,
        clock: normalizeClock(game, rules, value.clock),
        breaks: normalizeBreaks(value.breaks),
    };
}

/**
 * Remembers the options of the game played.
 *
 * @param storage the storage to write (localStorage when omitted)
 */
export function saveGameOptions(game: string, options: GameOptions, storage?: Pick<Storage, 'getItem' | 'setItem'>): void {
    try {
        const target = storage ?? localStorage;
        target.setItem(GAME_OPTIONS_STORAGE_KEY, JSON.stringify({ ...read(target), [game]: options }));
    } catch {
        // storage not available: the dialog starts with the defaults next time
    }
}
