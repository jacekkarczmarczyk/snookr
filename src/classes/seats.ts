import { isClaudeLevelId } from '../claude/levels';
import type { ClaudeLevelId } from '../claude/levels';
import { isHumanAccuracy } from './humanAccuracy';
import type { HumanAccuracy } from './humanAccuracy';

/**
 * Who plays for a player: a human at the page (with the accuracy of the hand chosen, SNKR-36; none: exact), or
 * Claude (through the API of the player, src/claude) at a level.
 */
export type Seat = { kind: 'human'; accuracy?: HumanAccuracy } | { kind: 'claude'; level: ClaudeLevelId };

export const HUMAN: Seat = Object.freeze({ kind: 'human' });

/**
 * The seat from the address (?p1=claude:pro&p2=human:club); anything else is an exact human.
 */
export function parseSeat(value: unknown): Seat {
    const [, kind, level] = typeof value === 'string' ? /^(claude|human):(.+)$/.exec(value) ?? [] : [];
    if (kind === 'claude' && isClaudeLevelId(level)) {
        return { kind: 'claude', level };
    }
    return kind === 'human' && isHumanAccuracy(level) ? { kind: 'human', accuracy: level } : HUMAN;
}

/**
 * The value of the address for the seat; undefined for an exact human (the default, left out of the address).
 */
export function seatParam(seat: Seat): string | undefined {
    if (seat.kind === 'claude') {
        return `claude:${seat.level}`;
    }
    return seat.accuracy ? `human:${seat.accuracy}` : undefined;
}

/** The accuracy of the hand of the player of the seat; undefined: exact, or Claude (its level has its own errors) */
export function seatAccuracy(seat: Seat | undefined): HumanAccuracy | undefined {
    return seat?.kind === 'human' ? seat.accuracy : undefined;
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
