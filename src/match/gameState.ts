import type { BallLook } from '../drawing';
import type { BoardNote,CallOptions, ShotCall } from '../rules';
import type { FrameStats, PlayerStats } from './matchStats';
import type { ClaudeConnection, Seat } from '../players/seats';
import type { TableBall } from '../physics/TableBall';
import type { CurrentGameState } from './TableController';
import type { SpinPower } from './SpinPower';

/*
 * The state of the game: what the controller tells the interface and the API of the player. They use this file, not the
 * controller.
 */

/**
 * Which commentary a replay says: the one said in the game (live), the one written afterwards on the timeline of the
 * match (replay, SNKR-99) or none.
 */
export const REPLAY_COMMENTARIES = ['live', 'replay', 'none'] as const;
export type ReplayCommentary = typeof REPLAY_COMMENTARIES[number];

/** What the page shows of a replay (GameState.replay) */
export interface ReplayState {
    /** The shot being played (its n in the record) and the shots of the record */
    shot: number;
    shots: number;
    paused: boolean;
    commentary: ReplayCommentary;
    /** Who played in the match; in the replay both seats are of humans, so that nobody plays */
    seats: [Seat, Seat];
}

export interface PlayerState {
    name: string;
    score?: number;
    breakValue?: number;
    framesWon?: number;
}

/**
 * Question shown in a dialog over the table, e.g. who plays next after a foul.
 */
export interface GameQuestion {
    title: string;
    /** Shown under the title; lines separated with \n */
    description: string;
    options: string[];
    /** The player who answers (e.g. the incoming player after a foul); null or left out: either player */
    decider?: number | null;
}

export interface GameState {
    /** Name of the game on the table (e.g. regular), null when no match is played */
    game: string | null;
    players: [PlayerState, PlayerState];
    /** Who plays for each player: a human or Claude at a level */
    seats: [Seat, Seat];
    spinPower: SpinPower;
    currentGameState: CurrentGameState;
    /** Notes of the rules under the panels of the players (e.g. snooker, frame ball, snookers required) */
    notes: [BoardNote[], BoardNote[]];
    currentPlayer: number;
    /** The match is won by the first player to win this number of frames */
    raceTo: number;
    /** Number of reds chosen for the match (used by the games with the choice, see hasRedsOption) */
    reds: number;
    /** Table chosen for the match, e.g. 12 or 9p (used by the games with the choice, see hasTableOption) */
    table: string;
    /** Variant of the rules chosen for the match, e.g. english for 8-ball ('' for the games without variants) */
    rules: string;
    /** The pool match is played with the shot clock of its variant */
    clock: boolean;
    /** Who breaks the next frame (SNKR-75): the players in turn, or the winner of the frame */
    breaks: BreakOrder;
    /** Index of the player who won the match, null while the match goes on */
    winner: number | null;
    /** The frame is over, the next one waits for the players (SNKR-90); null otherwise */
    frameOver: FrameOver | null;
    /** The statistics of the match once it is won (SNKR-91), null while it goes on */
    matchStats: MatchResult | null;
    /** Dialog waiting for the players' answer, null when there is none */
    choice: GameQuestion | null;
    /** What the player declared for the next shot (e.g. a push out), null when nothing */
    call: ShotCall<TableBall> | null;
    /** The next shot may be declared a push out (WPA 5.4) */
    pushOutAllowed: boolean;
    /** What the player may call before the next shot (null: nothing) */
    callOptions: CallOptions | null;
    /** A click on the table picks the called ball or pocket instead of aiming */
    calling: boolean;
    /** The shot clock of the shot, null: none */
    shotClock: ShotClockState | null;
    /** Seconds left of the frame clock (Snooker Shootout), null: none, or the time is up */
    frameClock: number | null;
    muted: boolean;
    /**
     * Who of Claude outside of the page waits for the events now, as the bridge of the dev server says (SNKR-102);
     * null: no bridge says it (the build, the tests), Claude counts as connected
     */
    claudeConnection: ClaudeConnection | null;
    /**
     * A record played again (SNKR-61): nobody plays meanwhile (the mouse, the keys of the spin and Ctrl+Z do nothing,
     * the clocks stand); null: no replay
     */
    replay: ReplayState | null;
    /** The players hold Claude back from its next move (SNKR-153), see claudeWaits */
    claudeHeld: boolean;
    /** Claude is about to shoot and lets the commentator end the sentence (SNKR-175): the clocks stand */
    claudeListens: boolean;
    /**
     * The match stands while the players try the table (SNKR-190), see startTrial: free, a human may shoot; shown, the
     * cue is shown at a test shot; again: the last shot of the match is played again (SNKR-163), see replayLastShot, or
     * the shots of a training, see replayTraining;
     * null: the match goes on
     */
    trial: 'free' | 'shown' | 'again' | null;
    /** A table without a match (SNKR-225), all its shots are trials; null: a match, or no game at all */
    training: TrainingState | null;
    /** There is a last shot to be played again */
    canReplayShot: boolean;
    /** The shot played again (trial: again) stands still (SNKR-239) */
    shotReplayPaused: boolean;
}

export interface TrainingState {
    /** The balls beside the table: their ids and how they look */
    off: { id: number; look: BallLook }[];
    /** The layout set by hand is not what lies on the table: it can be brought back */
    canRestore: boolean;
    /** There is something to be taken back: a shot or a change of the layout */
    canUndo: boolean;
    /** What was taken back last can be done again */
    canRedo: boolean;
    /** There are shots to be played again, see replayTraining */
    canReplay: boolean;
    /** Which of the shots is played again now, from 1; null: none */
    replay: { shot: number; of: number } | null;
    /** The shot the user asks Claude for (SNKR-233), null: none */
    asked: AskedShot | null;
    /** What was played for the user, or why it was not, in words (SNKR-237) */
    said: { text: string; refused: boolean } | null;
    /** Claude waits for such a shot now */
    claudeListens: boolean;
}

/** A shot asked of Claude, shown by clicks on the table if the user wants: what to pot and where, over which balls */
export interface AskedShot {
    /** The id of the ball to be potted; null: Claude picks the shot */
    ball: number | null;
    /** Index of the pocket */
    pocket: number | null;
    /** The balls to be hit on the way, in the order of the clicks */
    through: number[];
    /** What else Claude is to know, in the words of the user; empty: nothing (SNKR-237) */
    note: string;
    /** The clicks on the table point at it; the user waits for Claude; Claude has it and is about to play */
    stage: 'pointing' | 'sent' | 'taken';
    /** The game itself looks for the shot, not Claude (SNKR-237) */
    byGame?: boolean;
}

/** Who breaks the next frame (SNKR-75): alternate breaks, or winner breaks */
export type BreakOrder = 'alternate' | 'winner';

export const BREAK_ORDERS: readonly BreakOrder[] = ['alternate', 'winner'];

/** Who breaks the next frame: the other player than this time, or the winner of the frame (SNKR-75) */
export function nextBreaker(order: BreakOrder, breaker: number, winner: number): number {
    return order === 'winner' ? winner : 1 - breaker;
}

/** The end of a frame shown before the next one (SNKR-90) */
export interface FrameOver {
    stats: FrameStats;
    /** What the rules said about the end of the frame (e.g. the 8 potted on a foul), null: nothing */
    reason: string | null;
    /** Who breaks the next frame */
    nextBreaker: number;
    /** The game scores points: the statistics show the points and the breaks in points */
    byPoints: boolean;
}

/** The statistics of a match that is won (SNKR-91) */
export interface MatchResult {
    players: [PlayerStats, PlayerStats];
    frames: readonly FrameStats[];
    /** How long the frames took together (ms) */
    duration: number;
    byPoints: boolean;
    /** What the rules said about the end of the last frame, null: nothing */
    reason: string | null;
}

export interface ShotClockState {
    /** Seconds left for the shot */
    remaining: number;
    /** Seconds the extension adds */
    extension: number;
    /** The players who have taken their extension in this frame */
    extended: [boolean, boolean];
}

export const DEFAULT_RACE_TO = 4;
