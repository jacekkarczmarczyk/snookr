import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import type { SnookrShotData } from './SnookrShotData';

/**
 * Where the player may put the cue ball in hand: the D (snooker), anywhere on the table, behind the head string
 * (kitchen, WPA) or in baulk (blackball and English pool). The table checks the zone.
 */
export type CueBallZone = 'D' | 'anywhere' | 'kitchen' | 'baulk';

/**
 * State of the frame between two shots, as the rules of the game see it (the ball on, misses in a row, groups, ...).
 * Never changed in place: it is kept in the history for undo.
 */
export interface FrameState {
    /** The player at the table */
    readonly player: number;
}

/**
 * What the rules get to know about the match besides the balls.
 */
export interface RulesContext {
    /** Balls of the game (potted ones included) */
    balls: SnookrBallSet;
    cueBall: SnookrBall;
    /** Score of the frame before the shot */
    scores: [number, number];
    names: [string, string];
}

/**
 * How the next shot can be played; after a foul the other player usually chooses one of a few.
 */
export interface ShotChoice<S extends FrameState> {
    /** Text of the option in the dialog */
    label: string;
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
    respotOnly?: SnookrBallSet;
}

export interface ShotOutcome<S extends FrameState> {
    /** Points the players get for the shot */
    points: [number, number];
    /** Potted balls that come back to the table, the cue ball last (after a foul: in hand) */
    ballsToRespot: SnookrBallSet;
    /** The frame is over: the winner; the choices are ignored */
    winner: number | null;
    /** How the play goes on; with one choice and no question it is played at once */
    choices: ShotChoice<S>[];
    /** Dialog asking for one of the choices (also with one choice, as a message) */
    question: { title: string; description: string } | null;
}

/**
 * When the notes are made: the player is aiming, placing the cue ball in hand, or the balls are rolling.
 */
export type NotesPhase = 'aiming' | 'inHand' | 'rolling';

/**
 * Note under the panel of a player, e.g. "Snooker" or "Potrzebne snookery: 2".
 */
export interface BoardNote {
    text: string;
    /** Highlighted value after the text */
    value?: string | number;
    /** warning: orange, good: green, gold: golden */
    tone?: 'warning' | 'good' | 'gold';
}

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
 * Rules of a game (snooker, 8-ball, ...): one class per variant, see snookrRulesets.ts.
 */
export interface SnookrRuleset<S extends FrameState> {
    /**
     * State of the first shot of the frame (the breaking player has the cue ball in hand).
     */
    startFrame(breaker: number, balls: SnookrBallSet): S;

    /**
     * Result of the shot, called when the balls stop (the potted balls are still potted).
     */
    evaluate(state: S, shotData: SnookrShotData, context: RulesContext): ShotOutcome<S>;

    /**
     * How the shot goes so far, while the balls are rolling (for the sounds).
     */
    judge(state: S, shotData: SnookrShotData): 'scoring' | 'foul' | 'neutral';

    /**
     * Whether the ball may be hit first.
     */
    isBallOn(state: S, ball: SnookrBall): boolean;

    cueBallZone(state: S): CueBallZone;

    /**
     * Notes under the panels of the players.
     */
    getNotes(state: S, context: RulesContext, phase: NotesPhase): [BoardNote[], BoardNote[]];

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
     * seconds of the frame played; rules without one leave it out (a pool match may still be played with a clock,
     * see PoolVariant.shotClock).
     */
    shotClock?(state: S, frameSeconds: number): ShotClock | null;

    /**
     * The shot clock ran out before the shot: a standard foul (WEPF 6j, WPA 3.14, Snooker Shootout R16). Given by
     * the rules that can be played with a shot clock.
     */
    timeFoul?(state: S, context: RulesContext): ShotOutcome<S>;

    /**
     * Seconds of the frame clock, which starts with the opening stroke (Snooker Shootout R1); rules without one leave
     * it out.
     */
    readonly frameSeconds?: number;

    /**
     * The frame clock ran out, the balls at rest: the result of the frame (Snooker Shootout R1, R11, R14). Given with
     * frameSeconds.
     */
    timeUp?(state: S, context: RulesContext): ShotOutcome<S>;
}

/**
 * The shot clock: the seconds for each shot, counted from the moment the balls come to rest, and the seconds of the
 * extension, which each player may take once per frame (WEPF 6j); 0: no extension.
 */
export interface ShotClock {
    seconds: number;
    extension: number;
}
