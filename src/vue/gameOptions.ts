import type { BreakOrder } from '../classes/gameState';
import { normalizeCloth, normalizeLook } from '../drawing';
import type { ClothColor, TableLook } from '../drawing';
import { normalizeClock, normalizeReds, normalizeSavedRules, normalizeTable } from '../classes/snookrGames';
import { normalizeBreaks } from './snookrGames';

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
    /** How the table looks and its cloth (SNKR-30); the 12 ft snooker table always looks classic (tableAppearance) */
    look: TableLook;
    cloth: ClothColor;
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
    const rules = normalizeSavedRules(game, value.rules);
    const look = normalizeLook(value.look);
    return {
        reds: normalizeReds(game, value.reds),
        table: normalizeTable(game, value.table, rules),
        rules,
        clock: normalizeClock(game, rules, value.clock),
        breaks: normalizeBreaks(value.breaks),
        look,
        cloth: normalizeCloth(value.cloth, look),
    };
}

/**
 * Remembers the options of the game played; the ones not given stay as they were.
 *
 * @param storage the storage to write (localStorage when omitted)
 */
export function saveGameOptions(game: string, options: Partial<GameOptions>, storage?: Pick<Storage, 'getItem' | 'setItem'>): void {
    try {
        const target = storage ?? localStorage;
        const saved = read(target);
        target.setItem(GAME_OPTIONS_STORAGE_KEY, JSON.stringify({ ...saved, [game]: { ...saved[game], ...options } }));
    } catch {
        // storage not available: the dialog starts with the defaults next time
    }
}
