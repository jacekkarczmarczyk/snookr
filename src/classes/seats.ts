import { isClaudeLevelId } from '../claude/levels';
import type { ClaudeLevelId } from '../claude/levels';

/**
 * Who plays for a player: a human at the page, or Claude (through the API of the player, src/claude) at a level.
 */
export type Seat = { kind: 'human' } | { kind: 'claude'; level: ClaudeLevelId };

export const HUMAN: Seat = Object.freeze({ kind: 'human' });

/**
 * The seat from the address (?p1=claude:pro&p2=human); anything else is a human.
 */
export function parseSeat(value: unknown): Seat {
    const level = typeof value === 'string' ? /^claude:(.+)$/.exec(value)?.[1] : undefined;
    return isClaudeLevelId(level) ? { kind: 'claude', level } : HUMAN;
}

/**
 * The value of the address for the seat; undefined for a human (the default, left out of the address).
 */
export function seatParam(seat: Seat): string | undefined {
    return seat.kind === 'claude' ? `claude:${seat.level}` : undefined;
}

export function isClaudeSeat(seat: Seat | undefined): seat is Extract<Seat, { kind: 'claude' }> {
    return seat?.kind === 'claude';
}

/** Who of Claude outside of the page waits for the events now, as the bridge of the dev server says (SNKR-102) */
export interface ClaudeConnection {
    /** A session plays for the player */
    players: [boolean, boolean];
    /** A session commentates the match */
    commentator: boolean;
}

/**
 * Claude does not play yet for the player of the seat: the game waits for it (SNKR-102). Without the word of the
 * bridge (null: the build, the tests) Claude counts as connected.
 */
export function claudeAway(state: { seats: readonly Seat[]; claudeConnection: ClaudeConnection | null }, player: number): boolean {
    return isClaudeSeat(state.seats[player]) && state.claudeConnection !== null && !state.claudeConnection.players[player];
}

export function sameSeats(a: readonly Seat[], b: readonly Seat[]): boolean {
    return a.length === b.length && a.every((seat, index) => seatParam(seat) === seatParam(b[index]));
}
