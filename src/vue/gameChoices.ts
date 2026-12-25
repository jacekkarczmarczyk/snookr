import type { RouteLocationNamedRaw } from 'vue-router';
import type { BreakOrder } from '../match/gameState';
import { DEFAULT_REDS, defaultTable, GAMES, hasRedsOption, hasTableOption, normalizeClock, normalizeRules } from '../table/disciplines';
import type { Discipline } from '../table/disciplines';
import { getPoolVariant, isPoolGame, nineBallRules, POOL_GAMES } from '../table/poolGames';
import { POOL_TABLE_SIZES } from '../table/poolTable';
import { isClaudeSeat, seatParam } from '../players/seats';
import type { Seat } from '../players/seats';
import { BASE_TABLE_SIZE, TABLE_SIZES } from '../table/tableSize';
import { CLASSIC_APPEARANCE } from '../drawing';
import type { ClothColor, TableAppearance, TableLook } from '../drawing';
import { texts } from '../texts/i18n';
import type { GameRow } from './GameList';

/**
 * The games of the discipline with their names and descriptions in the current language.
 */
export function gameList(discipline: Discipline): GameRow[] {
    return GAMES[discipline].map(game => ({ ...game, ...texts().ui.games[game.id] }));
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
 * The choice of the shot clock: pool games (snooker has none, the Shoot Out has its own in the rules); the labels
 * give its seconds.
 */
export function clockOptions(game: string, rules: string): { value: string; label: string }[] {
    const clock = getPoolVariant(game, rules)?.shotClock;
    const { noClock, clock: withClock } = texts().ui;
    return clock ? [{ value: '0', label: noClock }, { value: '1', label: withClock(clock.seconds) }] : [];
}

/**
 * The name a player gets when nobody gave one: Gracz 1, Claude, or Claude 1 and Claude 2 against each other.
 */
export function defaultPlayerName(index: 0 | 1, seats: readonly Seat[]): string {
    return isClaudeSeat(seats[index])
        ? texts().ui.claude.name(seats.every(isClaudeSeat) ? index + 1 : null)
        : texts().ui.defaultPlayerNames[index];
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
export function gameLocation(discipline: string, game: string, reds: number = DEFAULT_REDS, table?: string, rules = '', clock?: boolean, seats?: readonly [Seat, Seat], breaks: BreakOrder = 'alternate'): RouteLocationNamedRaw {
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

/** Address of the training on the table of the game (SNKR-225), e.g. /training/pool/8ball?table=7 */
export function trainingLocation(discipline: string, game: string, reds: number, table: string, rules: string): RouteLocationNamedRaw {
    return { ...gameLocation(discipline, game, reds, table, rules), name: 'training' };
}
