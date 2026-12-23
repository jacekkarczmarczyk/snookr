import type { RouteLocationRaw } from 'vue-router';
import type { BreakOrder } from '../classes/SnookrController';
import { getPoolVariant, isPoolGame, nineBallRules, POOL_GAMES } from '../classes/snookrPoolGames';
import { isPoolTableSize, POOL_TABLE_SIZES } from '../classes/snookrPoolTable';
import { isClaudeSeat, seatParam } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { BASE_TABLE_SIZE, TABLE_SIZES } from '../classes/snookrTableSize';
import { CLASSIC_APPEARANCE } from '../drawing';
import type { ClothColor, TableAppearance, TableLook } from '../drawing';
import { texts } from '../texts/i18n';
import type { SnookrUiGame } from './SnookrUiGameList';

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

/**
 * The games of the discipline with their names and descriptions in the current language.
 */
export function gameList(discipline: Discipline): SnookrUiGame[] {
    return GAMES[discipline].map(game => ({ ...game, ...texts().ui.games[game.id] }));
}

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
 * Whether the look of the table and its cloth can be chosen (SNKR-30): pool and the smaller snooker tables; the 12 ft
 * snooker table stays as it always was.
 */
export function hasLookOption(game: string, table: string): boolean {
    return isPoolGame(game) || (hasTableOption(game) && table !== BASE_TABLE_SIZE);
}

/** How the table of the game looks: the look and the cloth chosen, the classic one where there is no choice */
export function tableAppearance(game: string, table: string, { look, cloth }: { look: TableLook; cloth: ClothColor }): TableAppearance {
    return hasLookOption(game, table) ? { look, cloth } : CLASSIC_APPEARANCE;
}

/**
 * The tables the game can be played on, with their labels.
 */
export function tableOptions(game: string): { value: string; label: string }[] {
    const { tables, poolTables } = texts().ui;
    return isPoolGame(game)
        ? POOL_TABLE_SIZES.map(size => ({ value: size, label: poolTables[size] }))
        : TABLE_SIZES.map(size => ({ value: size, label: tables[size] }));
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
 * no choice, or when the rules are chosen one by one (rulesChoices).
 */
export function rulesOptions(game: string): { value: string; label: string }[] {
    const variants = (POOL_GAMES[game] ?? []).filter(variant => !variant.nineBall);
    return variants.length > 1 ? variants.map(variant => ({ value: variant.id, label: texts().ui.variants[`${game}.${variant.id}`] })) : [];
}

/**
 * The rules of 9-ball chosen one by one (SNKR-122): the break box, the three-ball rule, the ball on the foot spot; each
 * option gives the variant with it and the other choices as they are. Empty for the other games.
 */
export function rulesChoices(game: string, rules: string): { key: string; label: string; tabs: { value: string; label: string }[] }[] {
    const choice = getPoolVariant(game, rules)?.nineBall;
    if (!choice) {
        return [];
    }
    const { breakBox, threeBalls, onSpot, yes, no } = texts().ui.start;
    return [
        { key: 'breakBox', label: breakBox, tabs: [{ value: nineBallRules({ ...choice, breakBox: true }), label: yes }, { value: nineBallRules({ ...choice, breakBox: false }), label: no }] },
        { key: 'threeBalls', label: threeBalls, tabs: [{ value: nineBallRules({ ...choice, threeBalls: true }), label: yes }, { value: nineBallRules({ ...choice, threeBalls: false }), label: no }] },
        { key: 'onSpot', label: onSpot, tabs: [{ value: nineBallRules({ ...choice, oneOnSpot: false }), label: '9' }, { value: nineBallRules({ ...choice, oneOnSpot: true }), label: '1' }] },
    ];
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
 * The choice of the shot clock: pool games (snooker has none, the Shoot Out has its own in the rules); the labels
 * give its seconds.
 */
export function clockOptions(game: string, rules: string): { value: string; label: string }[] {
    const clock = getPoolVariant(game, rules)?.shotClock;
    const { noClock, clock: withClock } = texts().ui;
    return clock ? [{ value: '0', label: noClock }, { value: '1', label: withClock(clock.seconds) }] : [];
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

/**
 * The name a player gets when nobody gave one: Gracz 1, Claude, or Claude 1 and Claude 2 against each other.
 */
export function defaultPlayerName(index: 0 | 1, seats: readonly Seat[]): string {
    return isClaudeSeat(seats[index])
        ? texts().ui.claude.name(seats.every(isClaudeSeat) ? index + 1 : null)
        : texts().ui.defaultPlayerNames[index];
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

/** Who breaks the next frame (SNKR-75): ?breaks=winner, else the players in turn */
export function normalizeBreaks(breaks: unknown): BreakOrder {
    return breaks === 'winner' ? 'winner' : 'alternate';
}

/**
 * Address of a game, e.g. /game/snooker/regular, /game/snooker/regular?reds=6&table=10 or
 * /game/pool/8ball?rules=english&clock=1 (see router.ts); the defaults are left out. Claude playing: p1=claude:pro;
 * the winner breaks: breaks=winner.
 */
export function gameLocation(discipline: string, game: string, reds: number = DEFAULT_REDS, table?: string, rules = '', clock?: boolean, seats?: readonly [Seat, Seat], breaks: BreakOrder = 'alternate'): RouteLocationRaw {
    const query: Record<string, string> = {};
    seats?.forEach((seat, index) => {
        const param = seatParam(seat);
        if (param) {
            query[`p${index + 1}`] = param;
        }
    });
    const variant = normalizeRules(game, rules);
    if (hasRedsOption(game) && reds !== DEFAULT_REDS) {
        query.reds = String(reds);
    }
    if (variant !== normalizeRules(game, '')) {
        query.rules = variant;
    }
    if (table !== undefined && hasTableOption(game) && table !== defaultTable(game, variant)) {
        query.table = table;
    }
    if (clock !== undefined && isPoolGame(game) && clock !== normalizeClock(game, variant, undefined)) {
        query.clock = clock ? '1' : '0';
    }
    if (breaks === 'winner') {
        query.breaks = breaks;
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
