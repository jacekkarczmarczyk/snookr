import type { Ball } from './ball';
import type { BoardNote, ChoiceOption, RulesMessage } from './messages';
import type { Shot } from './Shot';

/**
 * Where the player may put the cue ball in hand: the D (snooker), anywhere on the table, behind the head string
 * (kitchen, WPA), in the break box (the middle of the kitchen, tournaments of 9-ball and 10-ball) or in baulk (blackball
 * and English pool). The table checks the zone.
 */
export type CueBallZone = 'D' | 'anywhere' | 'kitchen' | 'breakBox' | 'breakEnds' | 'baulk';

/**
 * State of the frame between two shots, as the rules of the game see it (the ball on, misses in a row, groups, ...).
 * Never changed in place: it is kept in the history for undo.
 */
export interface FrameState {
    /** The player at the table */
    readonly player: number;
}

/**
 * What the rules get to know about the match besides the balls; B is the ball of the game (the rules give back
 * the same objects).
 */
export interface RulesContext<B extends Ball = Ball> {
    /** Balls of the game (potted ones included) */
    balls: readonly B[];
    cueBall: B;
    /** Score of the frame before the shot */
    scores: [number, number];
    /** A random number in [0, 1): the draws of the rules (who plays the re-spotted black, who starts the decider) */
    random: () => number;
}

/**
 * How the next shot can be played; after a foul the other player usually chooses one of a few.
 */
export interface ShotChoice<S extends FrameState, B extends Ball = Ball> {
    /** What the choice is, for the players; given when the players are told about it */
    option?: ChoiceOption;
    state: S;
    /** The player has the cue ball in hand */
    cueBallInHand: boolean;
    /** The balls go back where they were before the shot (the score stays) */
    restoreBalls?: boolean;
    /** The balls are racked again and the player of the state breaks */
    rerack?: boolean;
    /** The potted balls are racked again, the balls on the table stay (14.1 after fourteen balls) */
    rerackPotted?: boolean;
    /** The table is cleared and only these balls are spotted (the blue ball decider, Snooker Shootout R14) */
    respotOnly?: readonly B[];
}

export interface ShotOutcome<S extends FrameState, B extends Ball = Ball> {
    /** Points the players get for the shot */
    points: [number, number];
    /** Potted balls that come back to the table, the cue ball last (after a foul: in hand) */
    ballsToRespot: readonly B[];
    /** The frame is over: the winner; the choices are ignored */
    winner: number | null;
    /** How the play goes on; with one choice and no message it is played at once */
    choices: ShotChoice<S, B>[];
    /** What the players are told before the play goes on; they choose when there are several choices */
    message: RulesMessage | null;
}

/**
 * How the shot goes so far: the player scores, fouls, or neither.
 */
export type ShotJudgment = 'scoring' | 'foul' | 'neutral';

/**
 * When the notes are made: the player is aiming, placing the cue ball in hand, or the balls are rolling.
 */
export type NotesPhase = 'aiming' | 'inHand' | 'rolling';

/**
 * What the player may declare before the shot: always a ball, with these extras.
 */
export interface CallOptions {
    /** The pocket of the called ball (pool); the snooker nomination is the ball only */
    pocket: boolean;
    /** "Safety" instead of a ball (WPA 1.7, 2.16) */
    safety: boolean;
    /** The rails the called ball will hit, in order (bank pool, WPA 13.5) */
    rails?: boolean;
    /** A pocket chosen out of these, without a ball (the one-pocket breaker, WPA 12.3) */
    pocketChoice?: number[];
}

/**
 * Rules of a game (snooker, 8-ball, ...): one class per family of games, the variant in its options. B is the ball
 * of the game.
 */
export interface Ruleset<S extends FrameState, B extends Ball = Ball> {
    /**
     * State of the first shot of the frame (the breaking player has the cue ball in hand).
     */
    startFrame(breaker: number, balls: readonly B[]): S;

    /**
     * Result of the shot, called when the balls stop (the potted balls are still potted). Depends only on the
     * arguments and changes none of them.
     */
    evaluate(state: S, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<S, B>;

    /**
     * How the shot goes so far, while the balls are rolling (for the sounds).
     */
    judge(state: S, shotData: Shot<B>): ShotJudgment;

    /**
     * Whether the ball may be hit first.
     */
    isBallOn(state: S, ball: B): boolean;

    cueBallZone(state: S): CueBallZone;

    /**
     * Notes under the panels of the players.
     */
    getNotes(state: S, context: RulesContext<B>, phase: NotesPhase): [BoardNote[], BoardNote[]];

    /**
     * Whether the player may declare the shot a push out (WPA 5.4, 6.4); rules without push outs leave it out.
     */
    canPushOut?(state: S): boolean;

    /**
     * What the player may declare before the shot (null: nothing); rules without declarations leave it out.
     */
    callOptions?(state: S): CallOptions | null;

    /**
     * The shot clock the rules always have (Snooker Shootout R3: 15 seconds, 10 in the last five minutes), by the
     * seconds of the frame played; rules without one leave it out (a pool match may still be played with a clock of
     * the game).
     */
    shotClock?(state: S, frameSeconds: number): ShotClock | null;

    /**
     * The shot clock ran out before the shot: a standard foul (WEPF 6j, WPA 3.14, Snooker Shootout R16). Given by
     * the rules that can be played with a shot clock.
     */
    timeFoul?(state: S, context: RulesContext<B>): ShotOutcome<S, B>;

    /**
     * Seconds of the frame clock, which starts with the opening stroke (Snooker Shootout R1); rules without one leave
     * it out.
     */
    readonly frameSeconds?: number;

    /**
     * The frame clock ran out, the balls at rest: the result of the frame (Snooker Shootout R1, R11, R14). Given with
     * frameSeconds.
     */
    timeUp?(state: S, context: RulesContext<B>): ShotOutcome<S, B>;
}

/**
 * The shot clock: the seconds for each shot, counted from the moment the balls come to rest, and the seconds of the
 * extension, which each player may take once per frame (WEPF 6j); 0: no extension.
 */
export interface ShotClock {
    seconds: number;
    extension: number;
}
