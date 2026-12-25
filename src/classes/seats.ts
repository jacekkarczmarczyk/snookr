import { isClaudeLevelId } from '../claude/levels';
import type { ClaudeLevelId } from '../claude/levels';
import { claudePlayer, parseTraits, traitsParam } from '../claude/traits';
import type { ClaudeTraits } from '../claude/traits';
import { isHumanAccuracy, SPIN_DOT_BLUR, spinDotBlur } from './humanAccuracy';
import type { HumanAccuracy } from './humanAccuracy';

/**
 * Who plays for a player: a human at the page (with the accuracy of the hand chosen, SNKR-36; none: exact), or
 * Claude (through the API of the player, src/claude) at a level, or with its own traits made from the level (SNKR-142).
 */
export type Seat = { kind: 'human'; accuracy?: HumanAccuracy } | { kind: 'claude'; level: ClaudeLevelId; traits?: ClaudeTraits };

export const HUMAN: Seat = Object.freeze({ kind: 'human' });

/**
 * The seat from the address (?p1=claude:pro&p2=human:club, the own traits: claude:club:45-15-25-20-65); anything else is
 * an exact human.
 */
export function parseSeat(value: unknown): Seat {
    const [, kind, level] = typeof value === 'string' ? /^(claude|human):(.+)$/.exec(value) ?? [] : [];
    if (kind === 'claude') {
        const [id, own, ...rest] = level.split(':');
        const traits = parseTraits(own);
        return isClaudeLevelId(id) && !rest.length && (own === undefined || traits) ? { kind: 'claude', level: id, ...(traits ? { traits } : {}) } : HUMAN;
    }
    return kind === 'human' && isHumanAccuracy(level) ? { kind: 'human', accuracy: level } : HUMAN;
}

/**
 * The value of the address for the seat; undefined for an exact human (the default, left out of the address).
 */
export function seatParam(seat: Seat): string | undefined {
    if (seat.kind === 'claude') {
        return `claude:${seat.level}${seat.traits ? `:${traitsParam(seat.traits)}` : ''}`;
    }
    return seat.accuracy ? `human:${seat.accuracy}` : undefined;
}

/** The accuracy of the hand of the player of the seat; undefined: exact, or Claude (its level has its own errors) */
export function seatAccuracy(seat: Seat | undefined): HumanAccuracy | undefined {
    return seat?.kind === 'human' ? seat.accuracy : undefined;
}

/** The spin 1 on the board in px (SnookrUiSpinnerBall) */
const SPIN_DOT_SCALE = 24;

/**
 * How blurred the dot of the spin of the player of the seat is while aiming (px), 0: sharp. Claude (SNKR-136): by the
 * error of the spin of its level or traits, in the scale of the board; the club player and the pro come out as the
 * human ones, the amateur would be a cloud over the whole ball, so it has the blur of the human one.
 */
export function seatSpinDotBlur(seat: Seat | undefined): number {
    return isClaudeSeat(seat)
        ? Math.min(SPIN_DOT_BLUR.amateur, SPIN_DOT_SCALE * claudePlayer(seat.level, seat.traits).spinSigma)
        : spinDotBlur(seatAccuracy(seat));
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
    /** The game runs Claude by itself (the desktop app, SNKR-182): why somebody of it cannot act; left out: people start it */
    own?: {
        trouble: { players: [string | null, string | null]; commentator: string | null };
        retry: () => void;
    };
}

/**
 * Claude does not play yet for the player of the seat: the game waits for it (SNKR-102). Without the word of the
 * bridge (null: the build, the tests) Claude counts as connected.
 */
export function claudeAway(state: { seats: readonly Seat[]; claudeConnection: ClaudeConnection | null }, player: number): boolean {
    return isClaudeSeat(state.seats[player]) && state.claudeConnection !== null && !state.claudeConnection.players[player];
}

/**
 * The players hold Claude back (SNKR-153) and the next move is its own: it neither shoots nor answers till they let it
 * play. The balls of a shot played already roll on, a human plays as always.
 */
export function claudeWaits(state: {
    seats: readonly Seat[];
    claudeHeld: boolean;
    currentPlayer: number;
    currentGameState: { playing: boolean };
    choice: { decider?: number | null } | null;
}): boolean {
    const mover = state.choice ? state.choice.decider ?? null : state.currentPlayer;
    return state.claudeHeld && !state.currentGameState.playing && (mover === null ? state.seats.every(isClaudeSeat) : isClaudeSeat(state.seats[mover]));
}

export function sameSeats(a: readonly Seat[], b: readonly Seat[]): boolean {
    return a.length === b.length && a.every((seat, index) => seatParam(seat) === seatParam(b[index]));
}
