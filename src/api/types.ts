/*
 * The API of the game for a player outside of the page (Claude): plain JSON both ways, no objects of the game.
 *
 * Table units: the radius of a snooker ball is 1 (26.25 mm). On the screen the table x grows up and the table y to
 * the right (see GameRenderer.getScreenPosition).
 */

import type { PenShape } from '../drawing/penPainter';
import type { BoardNote, CallOptions, CueBallZone, RulesMessage } from '../rules';
import type { ClaudeLevelId } from '../players/levels';
import type { ClaudeTraits } from '../players/traits';

export interface XY {
    x: number;
    y: number;
}

/** A pocket; the place as seen on the screen */
export interface ApiPocket {
    /** The index of the pocket, used in the calls */
    id: number;
    x: number;
    y: number;
    radius: number;
    /** On the screen: the left end, the middle (side pockets) or the right end of the table */
    along: 'left' | 'middle' | 'right';
    /** On the screen: the top or the bottom cushion */
    across: 'top' | 'bottom';
    /**
     * The tips of the two jaws (SNKR-88): the centre of the pocket lies behind the cushion, so the ball is sent through
     * a point of the mouth between them, clear of both (pocketAim)
     */
    mouth?: { from: XY; to: XY; radius: number };
}

/** A cushion: a straight nose, or a rounded jaw of a pocket */
export type ApiCushion =
    | { kind: 'line'; from: XY; to: XY }
    | { kind: 'arc'; center: XY; radius: number };

export interface ApiTable {
    /** The outer size of the table, the cushions included */
    width: number;
    length: number;
    pockets: ApiPocket[];
    cushions: ApiCushion[];
    /** Snooker: the D (the cue ball in hand goes there, see turn.inHandZone) */
    d: { center: XY; radius: number } | null;
    /** Pool: the playing surface between the cushion noses and the lines (null for snooker) */
    pool: { x0: number; x1: number; y0: number; y1: number; headStringY: number; baulkY: number | null; breakBox: { x0: number; x1: number } | null; breakEnds: { x0: number; x1: number } | null; footSpot: XY; headSpot: XY } | null;
    /** Bank pool: the rails a call names, by their number */
    rails: Record<number, [XY, XY]> | null;
}

export interface ApiBall {
    /** The index of the ball in the game, the same for the whole match */
    id: number;
    /** white, red, yellow, ..., black (snooker), pool (pool object balls, told apart by the number) */
    type: string;
    /** Pool: the number (0 the cue ball); null for snooker */
    number: number | null;
    x: number;
    y: number;
    radius: number;
    potted: boolean;
    /** The ball may be hit first in the next shot */
    legalFirst: boolean;
}

export type ApiPhase =
    /** No match on the table */
    | 'idle'
    /** The player at the table aims */
    | 'aiming'
    /** The player at the table puts the cue ball in hand, then aims */
    | 'inHand'
    /** The balls roll */
    | 'rolling'
    /** A question of the rules (or of the players) is open, see ApiState.question */
    | 'question'
    /** Nothing can be played for a moment (e.g. a dialog is about to open) */
    | 'waiting'
    /** The players hold Claude back: its turn (or the question) is told again when it may play */
    | 'held'
    /** The match is over */
    | 'over';

export interface ApiCall {
    ball?: number;
    pocket?: number;
    rails?: number[];
    safety?: boolean;
    pushOut?: boolean;
}

export interface ApiQuestion {
    title: string;
    description: string;
    options: string[];
    /** The player who answers; null: a message, either player closes it (the only option) */
    decider: number | null;
}

export interface ApiState {
    game: { name: string; rules: string; reds: number; table: string } | null;
    table: ApiTable | null;
    balls: ApiBall[];
    turn: {
        /** The player at the table (-1 before the first frame) */
        player: number;
        phase: ApiPhase;
        /** The zone of the cue ball in hand (when phase is inHand) */
        inHandZone: CueBallZone | null;
        /** What the player may declare before the shot (null: nothing) */
        callOptions: CallOptions | null;
        /** The shot is not played before it is declared (the option of the players, SNKR-155) */
        callRequired: boolean;
        pushOutAllowed: boolean;
        /** What is declared now */
        call: ApiCall | null;
    };
    /**
     * level: the level of Claude playing for the player (null: no level, the shots exactly as given); claude: what the
     * player is like (null: no level)
     */
    players: { name: string; score: number; break: number; frames: number; level: ClaudeLevelId | null; claude: ApiClaudePlayer | null }[];
    raceTo: number;
    winner: number | null;
    notes: [BoardNote[], BoardNote[]];
    clocks: {
        shot: { remaining: number; extension: number; extended: [boolean, boolean] } | null;
        frame: number | null;
    };
    question: ApiQuestion | null;
    /** The strongest shot: power 100 (%) */
    maxShotPower: number;
}

/** A player of Claude (SNKR-142) */
export interface ApiClaudePlayer {
    /** 0 – 100 each; of the level when the player has none of its own */
    traits: ClaudeTraits;
    /** Whether the traits are its own, not those of the level */
    own: boolean;
    /** The level whose shots the player sees (by its head) */
    sees: ClaudeLevelId;
    /** Its errors, as scripts/claudeRoutes.mjs counts the chances with (the units: ClaudeLevel) */
    errors: { aim: number; aimPerPower: number; eye: number; power: number; spin: number; bridge: number; blunder: number };
}

export interface ApiSpin {
    /** Top (+) and back (−) spin, −1 … 1 */
    forward: number;
    /** Right (+) and left (−) side spin, −1 … 1; forward² + side² ≤ 1 */
    side: number;
}

export interface ApiShot {
    /** The point the cue ball is sent to (e.g. the ghost ball); the direction from the cue ball */
    aimAt: XY;
    /** 0 – 100: the part of the strongest shot */
    power: number;
    spin?: ApiSpin;
    /** How long the aim is shown before the shot (ms); then the cue feathers (about 2.5 s) and strikes. 0: at once */
    showFor?: number;
    /**
     * How hard the shot looks to the player, 0 (easy) – 1 (very hard): before it the player tries the cue in other
     * places, more often at a lower level (an amateur nearly always, a pro only before a hard shot). Only with showFor.
     */
    difficulty?: number;
}

/** debug: a line of the log; plan: the plan of the game (drawn on the table); comment: a comment of the match */
/** commentary: of the commentator of the match (SNKR-83), no player; read aloud unless the game is muted */
export type ApiSayKind = 'debug' | 'plan' | 'comment' | 'commentary';

/** A step of the plan, in the order of play */
export interface ApiPlanStep {
    /** The object ball (id) */
    ball: number;
    /** The pocket (id) */
    pocket?: number;
    /** Where the cue ball should stop after the shot */
    cueBallAt?: XY;
    kind?: 'pot' | 'safety' | 'combo' | 'break' | 'bank' | 'kick' | 'carom';
    /** The balls the shot goes through (ids), e.g. of a combination: the first ball hit first */
    via?: number[];
    /** The rails the ball goes off on its way to the pocket, in order (table.rails); a bank without them: the likeliest one */
    rails?: number[];
    /** The rails the cue ball goes off before it hits a ball; not drawn */
    cueRails?: number[];
}

/**
 * A step of the plan as Claude gives it: the ball by its id or, in pool, by its number (SNKR-110; the ids follow the
 * rack); with the number the balls of via are numbers too. The plan kept and drawn has the ids.
 */
export type ApiPlanStepAsked = Omit<ApiPlanStep, 'ball'> & ({ ball: number; number?: undefined } | { number: number; ball?: undefined });

/** What Claude says; the text is plain text */
export interface ApiSay {
    kind: ApiSayKind;
    text: string;
    /** Only with the kind plan */
    plan?: ApiPlanStep[];
    /** The path of the cue ball (e.g. simulate's cuePath), only with the kind plan; kept in the record, not drawn */
    cuePath?: XY[];
    /** How long the plan or the comment is shown (ms); left out: until the next one or the other player */
    ttl?: number;
    /**
     * Only with the commentary: the ids of the commentators whose words these are (SNKR-172), the one who draws first;
     * left out: those of the match now, empty: not known (an old record)
     */
    by?: string[];
}

/** One of the commentators speaks from the character of the words on (SNKR-173) */
export interface ApiTurnToSpeak {
    at: number;
    /** 0: the first of them, 1: the second */
    who: number;
}

/** What the commentator draws on the table when its voice comes to the character of the words (SNKR-158) */
export interface ApiDrawing {
    at: number;
    shapes: PenShape[];
    /** What is drawn already goes out first */
    wipe?: true;
}

export interface ApiMessage extends Omit<ApiSay, 'ttl'> {
    id: number;
    /** Only of the commentator */
    drawings?: ApiDrawing[];
    /** Only when the commentators are two: who speaks from where */
    turns?: ApiTurnToSpeak[];
    /** null: the commentator */
    player: number | null;
    /** Date.now() of the message and of its end (null: no end) */
    at: number;
    expiresAt: number | null;
}

/** The shot really played: the error of the level of the player added to the asked one */
export interface ApiExecutedShot {
    aimAt: XY;
    power: number;
    spin: ApiSpin;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- nothing more than ok by default
export type ApiResult<T extends object = {}> = ({ ok: true } & T) | { ok: false; error: string };

/** A RulesMessage with the balls as their ids */
export type ApiRulesMessage = Record<string, unknown> & { kind: RulesMessage['kind'] };

export type ApiEvent =
    /**
     * level, planDepth and simulations: of the player at the table (null: no level), how many balls ahead to plan and
     * how many shots may be simulated before this shot (SNKR-65)
     */
    | { type: 'turn'; player: number; phase: 'aiming' | 'inHand'; level: ClaudeLevelId | null; planDepth: number | null; simulations: number | null }
    | { type: 'question'; question: ApiQuestion }
    | { type: 'shotStarted'; player: number }
    | {
        type: 'shotCompleted';
        player: number;
        /** The shot as the level played it (the API shots; null: a shot of the mouse) */
        executed: ApiExecutedShot | null;
        /** The balls potted in the shot (ids) */
        potted: number[];
        /** The ball the cue ball hit first (id) */
        firstTouched: number | null;
        points: [number, number];
        foul: boolean;
        /** What the rules told the players */
        message: ApiRulesMessage | null;
        /** The frame is won by */
        winner: number | null;
    }
    | { type: 'said'; message: ApiMessage }
    | { type: 'frameOver'; winner: number; frames: [number, number] }
    | { type: 'matchOver'; winner: number }
    /** A new match is about to start; the players went back to the welcome screen (SNKR-182) */
    | { type: 'matchStarted' }
    | { type: 'matchLeft' };

export type ApiEventWithSeq = ApiEvent & { seq: number };

/** A command of the game (bridgeCommands of bridge.ts), its answer */
export type GameCall = <T extends object>(cmd: string, args?: unknown, player?: number) => Promise<ApiResult<T>>;
