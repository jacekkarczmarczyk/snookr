import { parseSeat, seatParam } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { LOCALES, texts } from '../texts/i18n';
import type { BreakOrder } from '../classes/gameState';
import { GAMES, isPlayable, normalizeClock, normalizeReds, normalizeSavedRules, normalizeTable } from '../classes/snookrGames';
import { normalizeBreaks } from './snookrGames';
import type { Discipline } from '../classes/snookrGames';

/**
 * The last match started (SNKR-114): the welcome screen opens with its game and options, so that the same match
 * again, or with one option changed, is one click away. Remembered in localStorage.
 */
export interface LastGame {
    discipline: Discipline;
    game: string;
    /** null: not valid, the default of the discipline */
    raceTo: number | null;
    reds: number;
    table: string;
    rules: string;
    clock: boolean;
    /** The names given; null: the default name of the seat (it follows the language) */
    names: [string | null, string | null];
    seats: [Seat, Seat];
    /** Who breaks the next frame (SNKR-75) */
    breaks: BreakOrder;
}

export const LAST_GAME_STORAGE_KEY = 'snookr.lastGame';

/** The version of what is stored: another one is not read */
const VERSION = 1;

/** The longest match to choose on the welcome screen (frames to win) */
export const MAX_RACE_TO = 11;

/** The discipline of a game that can be played, null for none */
export function disciplineOf(game: string): Discipline | null {
    return (Object.keys(GAMES) as Discipline[]).find(discipline => isPlayable(discipline, game)) ?? null;
}

/** A default name in any language (Gracz 1, Player 1, Claude, Claude 1…): not remembered as given */
function isDefaultName(name: string): boolean {
    return LOCALES.some(locale => {
        const { ui } = texts(locale);
        return ui.defaultPlayerNames.includes(name) || [null, 1, 2].some(number => ui.claude.name(number) === name);
    });
}

/**
 * Remembers the match started. Nothing for a game that cannot be played.
 *
 * @param storage the storage to write (localStorage when omitted)
 */
export function saveLastGame(game: string, names: readonly [string, string], raceTo: number, reds: number, table: string, rules: string, clock: boolean, seats: readonly [Seat, Seat], breaks: BreakOrder = 'alternate', storage?: Pick<Storage, 'setItem'>): void {
    const discipline = disciplineOf(game);
    if (!discipline) {
        return;
    }
    const value = {
        version: VERSION,
        discipline,
        game,
        raceTo,
        reds,
        table,
        rules,
        clock,
        names: names.map(name => isDefaultName(name) ? null : name),
        seats: seats.map(seat => seatParam(seat) ?? 'human'),
        breaks,
    };
    try {
        (storage ?? localStorage).setItem(LAST_GAME_STORAGE_KEY, JSON.stringify(value));
    } catch {
        // storage not available: the welcome screen starts with the defaults next time
    }
}

/**
 * The last match started; null when there is none, or it is of another version or a game that cannot be played. The
 * options that do not fit the game (any more) are its defaults.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadLastGame(storage?: Pick<Storage, 'getItem'>): LastGame | null {
    try {
        const saved: unknown = JSON.parse((storage ?? localStorage).getItem(LAST_GAME_STORAGE_KEY) ?? 'null');
        if (typeof saved !== 'object' || saved === null) {
            return null;
        }
        const value = saved as Record<string, unknown>;
        const game = String(value.game);
        const discipline = disciplineOf(game);
        if (value.version !== VERSION || !discipline || discipline !== value.discipline) {
            return null;
        }
        const rules = normalizeSavedRules(game, value.rules);
        const raceTo = Number(value.raceTo);
        const pair = (list: unknown): unknown[] => Array.isArray(list) ? [list[0], list[1]] : [undefined, undefined];
        const [name1, name2] = pair(value.names).map(name => typeof name === 'string' && name.trim() ? name : null);
        const [seat1, seat2] = pair(value.seats).map(parseSeat);
        return {
            discipline,
            game,
            raceTo: Number.isInteger(raceTo) && raceTo >= 1 && raceTo <= MAX_RACE_TO ? raceTo : null,
            reds: normalizeReds(game, value.reds),
            table: normalizeTable(game, value.table, rules),
            rules,
            clock: normalizeClock(game, rules, value.clock),
            names: [name1, name2],
            seats: [seat1, seat2],
            breaks: normalizeBreaks(value.breaks),
        };
    } catch {
        return null;
    }
}
