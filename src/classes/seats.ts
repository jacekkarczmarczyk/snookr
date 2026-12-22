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

export function sameSeats(a: readonly Seat[], b: readonly Seat[]): boolean {
    return a.length === b.length && a.every((seat, index) => seatParam(seat) === seatParam(b[index]));
}
