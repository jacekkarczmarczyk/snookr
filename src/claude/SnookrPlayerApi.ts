import { markRaw, reactive, toRaw, watch } from 'vue';
import { Point } from '../classes/Point';
import type { SnookrBall } from '../classes/SnookrBall';
import type { GameState } from '../classes/SnookrController';
import type { ClaudeConnection } from '../classes/seats';
import type { SnookrGame } from '../classes/SnookrGame';
import { railLines } from '../classes/snookrPoolTable';
import type { Vector } from '../classes/Vector';
import type { Ball, FrameState, Shot, ShotCall, ShotOutcome } from '../rules';
import type { HeldCueBall, PlanOnTable, ThoughtOnTable } from '../classes/SnookrRenderer';
import { displaySettings } from '../classes/displaySettings';
import type { PenMark } from '../drawing/penPainter';
import { thoughtTime } from '../drawing/thoughtPainter';
import { claudeWaits, isClaudeSeat, seatParam } from '../classes/seats';
import { ClaudeMessages } from './ClaudeMessages';
import type { ClaudeMessagesState } from './ClaudeMessages';
import { ballName, readCommentary } from './commentaryDrawing';
import { CommentatorPen } from './CommentatorPen';
import { CueThoughts } from './CueThoughts';
import type { CueThought } from './CueThoughts';
import { bridgeTroubleOf } from './cueBridge';
import { eyeError, turnShot } from './eyeError';
import { CLAUDE_LEVEL_IDS, executeShot, isClaudeLevelId, rehearsals, seededRandom } from './levels';
import type { ClaudeLevel, ClaudeLevelId } from './levels';
import { claudePlayer, headLevel, LEVEL_TRAITS } from './traits';
import type { ClaudeTraits } from './traits';
import { tuningOf } from '../classes/gameRecord';
import type { GameRecord, GameRecorder, GameSnapshot, RecordInfo } from '../classes/gameRecord';
import { loadStepsPerSecond } from '../classes/snookrPhysicsClock';
import { DEFAULT_TUNING, getPhysicsTuning, tunePhysics } from '../classes/snookrRealPhysics';
import { isFoulMessage } from '../classes/matchStats';
import { firstPosition, readReplayFile, RecordReplay, REPLAY_COMMENTARIES } from './recordReplay';
import type { ReplayHost, ReplayOptions, ReplayRecord, ReplayState } from './recordReplay';
import { firstContact, stepLines } from './shotLines';
import { ghostOf, lineScene, serializeTable, THOUGHT_POWER, thoughtWays } from './thoughtWays';
import type { ThoughtWays } from './thoughtWays';
import { simulateShot } from './simulateShot';
import { scriptShot } from './matchScript';
import type { ScriptShot } from './matchScript';
import { describeBalls, describeOptions, placesOf } from './tableFacts';
import type { BlockedShot, SimulatedShot, SimulationResult } from './simulateShot';
import type {
    ApiBall, ApiCall, ApiClaudePlayer, ApiEvent, ApiEventWithSeq, ApiExecutedShot, ApiMessage, ApiPhase, ApiPlanStep, ApiPlanStepAsked, ApiQuestion, ApiResult,
    ApiRulesMessage, ApiSay, ApiSayKind, ApiShot, ApiSpin, ApiState, XY,
} from './types';

declare global {
    interface Window {
        /** The API of the game when Claude can be connected with the page (see main.ts) */
        snookr?: SnookrPlayerApi;
    }
}

/**
 * What the API needs of the controller of the game (SnookrController gives it).
 */
export interface PlayerApiHost {
    /** The game on the table, null before a match */
    findGame(): SnookrGame | null;
    getGameState(): GameState;
    getFrameState(): FrameState | null;
    /** Puts the cue ball in hand there; false when the place is not allowed */
    placeCueBall(position: Point): boolean;
    setCall(call: ShotCall<SnookrBall> | null): void;
    /**
     * Shows the cue aimed at the point (null: as the mouse leaves it), the tip drawn back by pull ball radii; the ghost
     * ball where the cue ball first touches something (null: none, SNKR-159); with the ways of the balls when the player
     * only thinks about the shot
     */
    showAim(target: Point | null, pull?: number, ghost?: Point | null, thought?: ThoughtOnTable): void;
    /** Shows the cue ball in hand there, carried over the table (SNKR-162); it stays where it is. null: where it is */
    showCueBall(held: HeldCueBall | null): void;
    /** Draws the plan of the player at the table (null: none) */
    showPlan(plan: PlanOnTable | null): void;
    /** What the commentator draws at its words (SNKR-158), by the clock of performance.now() */
    showPen(marks: readonly PenMark[]): void;
    shotFired(data: { speed: Vector }): void;
    choose(index: number): void;
    extendShotClock(): void;
    gameCompleted(winner: number): void;
    onShotCompleted(listener: (shot: Shot, outcome: ShotOutcome<FrameState>, player: number) => void): void;
    onFrameCompleted(listener: (winner: number) => void): void;
    /** A match is about to start, the one before is over whatever its state; left out: not told */
    onMatchStarted?(listener: () => void): void;
    /** The game as it is now and set up from a snapshot (SNKR-61, a tool for the tests); left out: not offered */
    snapshot?(): GameSnapshot | null;
    restore?(snapshot: GameSnapshot): string | null;
    /** The balls for a test shot while the table is tried (SNKR-190), by their ids; left out: not offered */
    setUpTrial?(balls: readonly { id: number; x: number; y: number }[]): void;
}

/** The kinds of the messages of the rules that tell about a foul */
/** How long the aim is shown before the shot when the player does not say (ms) */
const DEFAULT_SHOW_FOR = 1000;

/** How long a test shot stands before the cue feathers (SNKR-190, ms) */
const TRIAL_SHOW_FOR = 1000;

/** One try of the cue in another place before the shot (SNKR-76): shown for hold … hold + spread ms */
const REHEARSAL = { hold: 700, spread: 500 };

/**
 * The feathering of a shown shot (SNKR-76): strokes back and forth, then a backswing longer for a stronger shot, a
 * pause and the strike. The times are ms, the lengths ball radii.
 */
const FEATHER = { strokes: 3, stroke: 280, length: 1.2, lengthPerPower: 1.5, backswing: 450, back: 2, backPerPower: 5, pause: 150, strike: 60, frame: 25 };

/** So many of the nearest balls on the cue looks at while Claude has not tried anything yet (SNKR-140) */
const FIRST_LOOKS = 3;

/** How many events are kept for the players who ask for the ones they missed */
const EVENT_BUFFER = 500;

const EPSILON = 1e-9;

/** The answer to a command while the players hold Claude back (SNKR-153); scripts/claude.mjs knows it and waits */
const HELD = 'Claude is held back: the turn is told again when it may play';

/** The most shots of one simulate call */
const MAX_SIMULATIONS = 200;

/**
 * How long one simulate call may take (ms); the shots after that are left out (truncated). A shot on the full
 * snooker table takes ~16 – 22 ms (Node, 22 balls), so ~150 shots fit, and the bridge waits 5 s for the answer.
 */
const SIMULATION_TIME = 3000;

/** How long a replay waits for the game of the record to be loaded (ms) */
const REPLAY_OPEN_TIME = 15000;

const SAY_KINDS: readonly ApiSayKind[] = ['debug', 'plan', 'comment', 'commentary'];
const PLAN_KINDS: readonly NonNullable<ApiPlanStep['kind']>[] = ['pot', 'safety', 'combo', 'break', 'bank', 'kick', 'carom'];
const MAX_TEXT = 2000;
const MAX_PLAN = 20;
const MAX_PATH = 1000;
/** The rails of a step of the plan (table.rails), the same numbers on a snooker table */
const RAILS: readonly number[] = [1, 2, 3, 4, 5, 6];
const MAX_RAILS = 4;
/** The longest ttl of a message: 10 minutes */
const MAX_TTL = 600000;

/**
 * The game for a player outside of the page (Claude): the state as plain JSON, the commands of the player at the
 * table, the events. A command of a player whose turn it is not, or with wrong data, changes nothing and says why.
 *
 * @see types.ts for the units and the axes
 */
export class SnookrPlayerApi {
    private seq = 0;
    private readonly events: ApiEventWithSeq[] = [];
    private readonly listeners: ((event: ApiEventWithSeq) => void)[] = [];
    /** The last turn and question told, so that a change of the reactive state is told once */
    private lastTurnKey = '';
    private lastQuestion: unknown = null;
    /** A turn of the match has been told: leaving it is told too */
    private inMatch = false;
    /** The levels of Claude playing for the players (null: no level, the shots exactly as given) */
    private readonly levels: [ClaudeLevelId | null, ClaudeLevelId | null] = reactive([null, null]);
    /** Their own traits (null: those of the level) */
    private traits: [ClaudeTraits | null, ClaudeTraits | null] = [null, null];
    /** The shots each player has simulated before the shot to come (the budget of the level, SNKR-65) */
    private simulated: [number, number] = [0, 0];
    private random: () => number = seededRandom(Date.now());
    /** A shot is being shown before it is played */
    private shooting = false;
    /** The last shot of the API as played, for its shotCompleted (null: the shot of the mouse) */
    private executed: ApiExecutedShot | null = null;
    /** What Claude says (see say): the plan is drawn on the table, the commentary read aloud */
    private readonly messages = new ClaudeMessages();
    private readonly pen: CommentatorPen;
    private planTimer: ReturnType<typeof setTimeout> | undefined;
    /** The last message before the last shot: a plan up to it is played, off the table for good (SNKR-144) */
    private playedMessage = 0;
    /** The record played again now (SNKR-61) */
    private replaying: RecordReplay | null = null;
    /** The game of a record is being opened: it is no match, its turns are nobody's (SNKR-185) */
    private openingReplay = false;
    private gameOpener: ((position: GameSnapshot) => Promise<void>) | null = null;
    /** The cue shows what Claude tries while it thinks (SNKR-140) */
    private readonly thoughts: CueThoughts;
    /** Where the balls go in the shots it thinks about */
    private readonly thoughtWays = new WeakMap<CueThought, ThoughtWays>();

    /**
     * @param recorder records the games (SNKR-61): told what the players say and shoot
     */
    constructor(private readonly host: PlayerApiHost, private readonly recorder: GameRecorder | null = null) {
        this.thoughts = new CueThoughts({
            cueBall: () => this.checkTurn(undefined) ? null : xy(host.findGame()!.getCueBall().getPosition()),
            show: (thought, pull, since) => {
                const { aimAt, spin, cueBallAt } = thought;
                const { thinking } = displaySettings;
                this.setSpin(spin);
                const shown = since === null || thinking === 'off' ? undefined : { ...this.waysOf(thought), look: thinking, since };
                // the ghost would jump over the balls and the cushions the cue swings past; the one that rolls is enough
                host.showAim(Point.create(aimAt.x, aimAt.y), pull, since === null || thinking === 'ghosts' ? null : this.ghostOf(aimAt, cueBallAt), shown);
            },
            lasts: thought => displaySettings.thinking === 'off' ? 0 : thoughtTime(displaySettings.thinking, this.waysOf(thought).rolls),
            hide: () => host.showAim(null),
            carry: ball => host.showCueBall(ball && { at: Point.create(ball.at.x, ball.at.y), under: Point.create(ball.under.x, ball.under.y), height: ball.height }),
            // not the dice of the errors: the same seed keeps giving the same shots
            random: Math.random,
        });
        this.pen = new CommentatorPen(marks => host.showPen(marks));
        host.onShotCompleted((shot, outcome, player) => {
            this.emit(this.shotCompletedEvent(shot, outcome, player, this.executed));
            this.executed = null;
        });
        host.onFrameCompleted(winner => {
            this.messages.clearPlans();
            const [player0, player1] = host.getGameState().players;
            this.emit({ type: 'frameOver', winner, frames: [player0.framesWon ?? 0, player1.framesWon ?? 0] });
        });
        host.onMatchStarted?.(() => {
            this.lastTurnKey = '';
            this.inMatch = false;
            this.emit({ type: 'matchStarted' });
        });
        const gameState = host.getGameState();
        // the levels of the match chosen on the welcome screen (or in the address)
        watch(
            () => gameState.seats.map(seat => isClaudeSeat(seat) ? seatParam(seat) : '').join(),
            () => {
                const [first, second] = [gameState.seats[0], gameState.seats[1]].map(seat => isClaudeSeat(seat) ? seat : null);
                this.setLevels([first?.level ?? null, second?.level ?? null], Date.now(), [first?.traits ?? null, second?.traits ?? null]);
            },
            { immediate: true },
        );
        watch(
            // the game itself too: it is known only after the table is set, and gone when the match is left (SNKR-182)
            () => [gameState.game, gameState.currentGameState.shooting, gameState.currentGameState.settingCueBall, gameState.currentGameState.playing, gameState.currentPlayer, gameState.choice, gameState.winner, gameState.claudeHeld, gameState.trial] as const,
            () => this.observe(),
        );
        watch(() => gameState.trial !== null, trial => {
            if (trial) {
                this.thoughts.stop();
                this.thoughts.release();
                this.pen.clear();
            }
            this.updatePlan();
        });
        watch(
            () => [this.messages.state.plans, gameState.currentPlayer] as const,
            () => this.updatePlan(),
            { deep: true },
        );
        watch(() => gameState.currentGameState.playing, playing => {
            if (playing) {
                this.playedMessage = this.messages.state.log.at(-1)?.id ?? 0;
                this.updatePlan();
                this.pen.clear();
            }
        });
    }

    /**
     * Draws the plan of the player at the table, and removes it when its time is over or
     * with the shot: the next one comes with the plan of the next shot.
     */
    private updatePlan(): void {
        clearTimeout(this.planTimer);
        const game = this.host.findGame();
        const message = this.messages.state.plans[this.host.getGameState().currentPlayer];
        if (!game || !message?.plan || message.id <= this.playedMessage || this.host.getGameState().trial) {
            this.host.showPlan(null);
            return;
        }
        if (message.expiresAt !== null) {
            this.planTimer = setTimeout(() => this.messages.expire(Date.now()), Math.max(0, message.expiresAt - Date.now()));
        }
        const balls = game.getBallSet().map(ball => ball);
        const scene = lineScene(game);
        const { plan } = message;
        this.host.showPlan({
            steps: plan.map((step, index) => {
                // the cue ball plays the step from where the one before leaves it
                const from = index ? plan[index - 1].cueBallAt ?? null : scene.balls[scene.cue];
                return {
                    number: index + 1,
                    ball: balls[step.ball],
                    ways: stepLines(step, from, scene).map(points),
                    through: (step.via ?? []).map(id => balls[id]),
                    cueBallAt: step.cueBallAt ? Point.create(step.cueBallAt.x, step.cueBallAt.y) : null,
                };
            }),
        });
    }

    /** Where the balls would go in the shot Claude thinks about (SNKR-164), by the physics of the game */
    private waysOf(thought: CueThought): ThoughtWays {
        let ways = this.thoughtWays.get(thought);
        if (!ways) {
            ways = thoughtWays(this.host.findGame()!, thought);
            this.thoughtWays.set(thought, ways);
        }
        return ways;
    }

    private ghostOf(aimAt: XY, cueBallAt?: XY): Point | null {
        const game = this.host.findGame();
        return game && ghostOf(game, aimAt, cueBallAt);
    }

    /**
     * For each shot the ball the cue ball goes straight into though the rules do not let it hit this ball first
     * (SNKR-159): there is no use in trying it. null: none; off a cushion or with a push out any ball will do.
     */
    private illegalFirst(shots: readonly Pick<SimulatedShot, 'aimAt' | 'cueBallAt' | 'call'>[]): (number | null)[] {
        const game = this.host.findGame();
        if (!game) {
            return shots.map(() => null);
        }
        const scene = lineScene(game);
        const radius = game.getCueBall().getBallRadius();
        const legal = this.serializeBalls(game, this.host.getFrameState()).map(ball => ball.legalFirst);
        return shots.map(({ aimAt, cueBallAt, call }) => {
            const balls = cueBallAt ? scene.balls.map((ball, id) => id === scene.cue ? { ...cueBallAt, radius } : ball) : scene.balls;
            const ball = firstContact(aimAt, { ...scene, balls })?.ball ?? null;
            return ball === null || legal[ball] || (call ?? this.host.getGameState().call)?.pushOut ? null : ball;
        });
    }

    // ---- the state ----

    getState(): ApiState {
        const game = this.host.findGame();
        const gameState = this.host.getGameState();
        const frameState = this.host.getFrameState();
        const balls = game ? this.serializeBalls(game, frameState) : [];
        const shotClock = gameState.shotClock;
        return {
            game: game && gameState.game !== null ? { name: gameState.game, rules: gameState.rules, reds: gameState.reds, table: gameState.table } : null,
            table: game ? serializeTable(game) : null,
            balls,
            turn: {
                player: gameState.currentPlayer,
                phase: this.phase(),
                inHandZone: game && frameState && gameState.currentGameState.settingCueBall ? game.getRuleset().cueBallZone(frameState) : null,
                callOptions: gameState.callOptions ? { ...gameState.callOptions } : null,
                pushOutAllowed: gameState.pushOutAllowed,
                call: game ? this.serializeCall(game, gameState.call) : null,
            },
            players: gameState.players.map((player, index) => ({
                name: player.name,
                score: player.score ?? 0,
                break: player.breakValue ?? 0,
                frames: player.framesWon ?? 0,
                level: this.levels[index] ?? null,
                claude: this.describeClaude(index),
            })),
            raceTo: gameState.raceTo,
            winner: gameState.winner,
            notes: [[...gameState.notes[0]], [...gameState.notes[1]]],
            clocks: {
                shot: shotClock ? { remaining: shotClock.remaining, extension: shotClock.extension, extended: [...shotClock.extended] } : null,
                frame: gameState.frameClock,
            },
            question: this.question(),
            maxShotPower: game?.getPhysics().getSetting('maxShotPower') ?? 0,
        };
    }

    /** The table in words for the commentator (SNKR-158): the balls and, in the turn of Claude, what it may play */
    describe(): ApiResult<{ balls: string; options: string[]; places: Record<string, string> }> {
        const state = this.getState();
        return state.table ? { ok: true, balls: describeBalls(state), options: describeOptions(state), places: placesOf(state) } : fail('no match is played');
    }

    // ---- the levels ----

    /**
     * Sets the levels of Claude for the players (null: no level). Set by the game (the welcome screen), never through
     * the bridge: Claude does not choose its own level.
     *
     * @param seed of the errors of the shots (the same seed, the same errors)
     * @param traits of the players that have their own (SNKR-142)
     */
    setLevels(levels: [ClaudeLevelId | null, ClaudeLevelId | null], seed: number = Date.now(), traits: [ClaudeTraits | null, ClaudeTraits | null] = [null, null]): ApiResult {
        if (!Array.isArray(levels) || levels.length !== 2 || !levels.every(level => level === null || isClaudeLevelId(level))) {
            return fail(`two levels: null or one of ${CLAUDE_LEVEL_IDS.join(', ')}`);
        }
        this.levels[0] = levels[0];
        this.levels[1] = levels[1];
        this.traits = [traits[0] && { ...traits[0] }, traits[1] && { ...traits[1] }];
        this.simulated = [0, 0];
        this.random = seededRandom(seed);
        return { ok: true };
    }

    /**
     * Who of Claude waits for the events (SNKR-102), from the bridge of the dev server: the game shows it and its clocks
     * wait for Claude to play.
     */
    setConnection(connection: ClaudeConnection): void {
        this.host.getGameState().claudeConnection = {
            players: [connection.players[0], connection.players[1]],
            commentator: connection.commentator,
            ...(connection.own ? { own: connection.own } : {}),
        };
    }

    private levelOf(player: number): ClaudeLevel | null {
        const id = this.levels[player];
        return id ? claudePlayer(id, this.traits[player]) : null;
    }

    private describeClaude(player: number): ApiClaudePlayer | null {
        const id = this.levels[player];
        const level = this.levelOf(player);
        if (!id || !level) {
            return null;
        }
        const own = this.traits[player];
        return {
            traits: { ...(own ?? LEVEL_TRAITS[id]) },
            own: own !== null,
            sees: own ? headLevel(own.head) : id,
            errors: { aim: level.aimSigma, aimPerPower: level.aimPerPower, eye: level.eyeSigma, power: level.powerSigma, spin: level.spinSigma, bridge: level.bridge, blunder: level.blunderRate },
        };
    }

    // ---- the commands ----

    /**
     * Puts the cue ball in hand (in the zone of the rules, not on another ball).
     *
     * @param player the player who gives the command (left out: whoever is at the table)
     */
    placeCueBall(position: XY, player?: number): ApiResult {
        const check = this.checkTurn(player);
        if (check) {
            return check;
        }
        if (!this.host.getGameState().currentGameState.settingCueBall) {
            return fail('the cue ball is not in hand');
        }
        if (!isXY(position)) {
            return fail('the position needs the numbers x and y');
        }
        const before = xy(this.host.findGame()!.getCueBall().getPosition());
        if (!this.host.placeCueBall(Point.create(position.x, position.y))) {
            return fail('the cue ball cannot be put there (outside of the zone or on another ball)');
        }
        // the lines of the plan start at the cue ball
        this.updatePlan();
        // what was tried from the other places is over; the shot thought about from here is the one to look at (SNKR-162)
        const chosen = this.thoughts.from(position);
        if (this.mayThink()) {
            this.thoughts.placed(before);
        } else {
            this.thoughts.stop();
            this.thoughts.release();
        }
        if (chosen) {
            this.think([{ aimAt: chosen.aimAt, power: chosen.power, spin: chosen.spin }]);
        } else {
            this.lookAtBallsOn();
        }
        void this.thoughts.settle();
        return { ok: true };
    }

    /**
     * Declares the ball (and the pocket, the rails) of the next shot, as the rules ask (turn.callOptions); the ball by
     * its id or, in pool, by its number (SNKR-110).
     */
    call(call: { ball?: number; number?: number; pocket?: number; rails?: number[] }, player?: number): ApiResult {
        const check = this.checkTurn(player);
        if (check) {
            return check;
        }
        const game = this.host.findGame()!;
        const gameState = this.host.getGameState();
        const options = gameState.callOptions;
        if (!options) {
            return fail('nothing can be declared before this shot');
        }
        const pots = game.getTable().getTablePots().getPots();
        if (options.pocketChoice) {
            if (call.pocket === undefined || !options.pocketChoice.includes(call.pocket)) {
                return fail(`choose one of the pockets ${options.pocketChoice.join(', ')}`);
            }
            this.host.setCall({ pocket: call.pocket });
            return { ok: true };
        }
        if (call.ball !== undefined && call.number !== undefined) {
            return fail('declare the ball by its id or by its number (pool), not both');
        }
        const id = call.number === undefined ? call.ball : this.idOfNumber(game, call.number);
        const ball = id === undefined ? undefined : game.getBallSet().map(each => each)[id];
        if (!ball || ball.isPotted() || ball === game.getCueBall()) {
            return fail('declare an object ball on the table (its id, or its number in pool)');
        }
        const frameState = this.host.getFrameState()!;
        // pool: any ball may be called (e.g. a combination); snooker: the nominated ball must be a ball on
        if (!options.pocket && !game.getRuleset().isBallOn(frameState, ball)) {
            return fail('this ball cannot be nominated');
        }
        if (options.pocket && (call.pocket === undefined || !Number.isInteger(call.pocket) || call.pocket < 0 || call.pocket >= pots.length)) {
            return fail('declare the pocket too (its id)');
        }
        const layout = game.getTable().getPoolLayout();
        const rails = options.rails ? call.rails ?? [] : undefined;
        if (rails && (!rails.length || !layout || rails.some(rail => !(rail in railLines(layout))))) {
            return fail('declare the rails the ball will hit, in order (see table.rails)');
        }
        this.host.setCall({ ball: markRaw(ball), pocket: options.pocket ? call.pocket : undefined, rails });
        return { ok: true };
    }

    /** Declares a safety instead of a ball (WPA 1.7) */
    callSafety(player?: number): ApiResult {
        const check = this.checkTurn(player);
        if (check) {
            return check;
        }
        if (!this.host.getGameState().callOptions?.safety) {
            return fail('a safety cannot be declared before this shot');
        }
        this.host.setCall({ safety: true });
        return { ok: true };
    }

    /** Declares a push out (WPA 5.4) */
    callPushOut(player?: number): ApiResult {
        const check = this.checkTurn(player);
        if (check) {
            return check;
        }
        if (!this.host.getGameState().pushOutAllowed) {
            return fail('this shot cannot be a push out');
        }
        this.host.setCall({ pushOut: true });
        return { ok: true };
    }

    /**
     * Shows the cue aimed at the point, with the spin (nothing is played).
     */
    aim(shot: Pick<ApiShot, 'aimAt' | 'spin'>, player?: number): ApiResult {
        const check = this.checkTurn(player) ?? this.checkShot({ ...shot, power: 1 });
        if (check) {
            return check;
        }
        this.showShot(shot);
        this.think([shot]);
        return { ok: true };
    }

    private showShot(shot: Pick<ApiShot, 'aimAt' | 'spin'>): void {
        this.setSpin(shot.spin);
        this.host.showAim(Point.create(shot.aimAt.x, shot.aimAt.y), 0, this.ghostOf(shot.aimAt));
    }

    /**
     * The shots the player at the table thinks about (SNKR-140), e.g. the pots found outside of the page: the cue shows
     * some of them, the newest first; nothing is played. The simulated shots are shown so by themselves. Those straight
     * into a ball that may not be hit first are not shown (SNKR-159). With the cue ball in hand a shot may say the place it
     * is played from (cueBallAt): the cue ball is carried there to show it, and not put there (SNKR-162). With the power
     * of the shot the balls are shown going as they will (SNKR-164).
     */
    consider(shots: (Pick<SimulatedShot, 'aimAt' | 'spin' | 'cueBallAt'> & { power?: number })[], player?: number): ApiResult {
        if (!Array.isArray(shots) || !shots.length || shots.length > MAX_SIMULATIONS) {
            return fail(`give 1 – ${MAX_SIMULATIONS} shots`);
        }
        const check = this.checkTurn(player) ?? shots.map(shot => this.checkShot({ ...shot, power: shot?.power ?? THOUGHT_POWER }, shot?.cueBallAt)).find(Boolean);
        if (check) {
            return check;
        }
        this.think(shots);
        return { ok: true };
    }

    /** Only Claude thinks with the cue in the hand; not once the shot is on its way */
    private mayThink(): boolean {
        return !this.shooting && !this.checkTurn(undefined) && this.levelOf(this.host.getGameState().currentPlayer) !== null;
    }

    private think(shots: CueThought[]): void {
        const game = this.host.findGame();
        if (game && this.mayThink()) {
            // from another place only with the cue ball in hand, and where it may be put
            const inHand = this.host.getGameState().currentGameState.settingCueBall;
            const possible = shots.filter(({ cueBallAt }) => !cueBallAt || inHand && game.validateCueBallPosition(Point.create(cueBallAt.x, cueBallAt.y)));
            const blockers = this.illegalFirst(possible);
            this.thoughts.add(possible.filter((_, index) => blockers[index] === null)
                .map(({ aimAt, power, spin, cueBallAt }) => ({ aimAt: { ...aimAt }, power, spin, ...(cueBallAt ? { cueBallAt: { ...cueBallAt } } : {}) })));
        }
    }

    /** Before the first try the player looks at the nearest balls on it sees; at none, there is no cue on the table yet */
    private lookAtBallsOn(): void {
        const game = this.host.findGame();
        if (!game || !this.mayThink()) {
            return;
        }
        const cueBall = xy(game.getCueBall().getPosition());
        const distance = (ball: XY): number => Math.hypot(ball.x - cueBall.x, ball.y - cueBall.y);
        const looks = this.serializeBalls(game, this.host.getFrameState())
            .filter(ball => ball.legalFirst)
            .sort((one, other) => distance(one) - distance(other))
            .map(({ x, y }) => ({ aimAt: { x, y } }));
        const blockers = this.illegalFirst(looks);
        const seen = looks.filter((_, index) => blockers[index] === null).slice(0, FIRST_LOOKS);
        if (seen.length) {
            this.think(seen);
        } else {
            this.host.showAim(null);
        }
    }

    /**
     * Plays the shot: the cue ball towards aimAt with the power (% of the strongest shot) and the spin, after showing
     * the aim for showFor ms. The level of the player at the table adds its error: executed is the shot played.
     */
    async shoot(shot: ApiShot, player?: number): Promise<ApiResult<{ executed: ApiExecutedShot }>> {
        const check = this.checkTurn(player) ?? this.checkShot(shot);
        if (check) {
            return check;
        }
        // the choice is made: the cue does not go on with the tries
        this.thoughts.stop();
        this.shooting = true;
        try {
            return await this.playShot(shot, player);
        } finally {
            this.shooting = false;
        }
    }

    private async playShot(shot: ApiShot, player: number | undefined): Promise<ApiResult<{ executed: ApiExecutedShot }>> {
        const showFor = shot.showFor ?? DEFAULT_SHOW_FOR;
        if (showFor > 0) {
            await this.thoughts.settle();
            await this.rehearse(shot, player);
            if (!this.checkTurn(player)) {
                this.showShot(shot);
            }
            await sleep(showFor);
            if (!this.checkTurn(player)) {
                await this.feather(shot.aimAt, shot.power);
            }
            // the shot clock may have run out or the player may have left meanwhile
            const late = this.checkTurn(player);
            if (late) {
                return late;
            }
        }
        this.thoughts.release();
        const game = this.host.findGame()!;
        const cueBall = game.getCueBall().getPosition();
        const shooter = this.host.getGameState().currentPlayer;
        const asked: ApiExecutedShot = { aimAt: { ...shot.aimAt }, power: shot.power, spin: this.setSpin(shot.spin) };
        // the level of the player at the table, whoever gives the command
        const level = this.levelOf(shooter);
        // the eye aims off cushions a little wrong, then the hand plays it a little wrong
        const aimed = level?.eyeSigma ? turnShot(xy(cueBall), asked, eyeError(game, asked, level.eyeSigma, this.random)) : asked;
        const executed = level ? executeShot(level, xy(cueBall), aimed, this.random, bridgeTroubleOf(game, aimed.aimAt)) : asked;
        executed.spin = this.setSpin(executed.spin);
        const speed = cueBall.createVectorTo(Point.create(executed.aimAt.x, executed.aimAt.y)).normalize(executed.power / 100 * game.getPhysics().getSetting('maxShotPower'));
        this.emit({ type: 'shotStarted', player: shooter });
        // the next shot has its own simulations
        this.simulated[shooter] = 0;
        this.host.showAim(null);
        this.executed = executed;
        this.recorder?.apiShotFired({ asked, executed });
        this.host.shotFired({ speed });
        return { ok: true, executed };
    }

    /**
     * A test shot while the table is tried (SNKR-190): the balls stand there for a moment, the cue feathers and strikes
     * exactly as told, whoever's turn it is in the match. False: the trial ended before the strike.
     *
     * @param power asked for at the strike too: the physics may be changed meanwhile
     */
    async tryShot({ balls, aimAt, power, spin }: { balls: { id: number; x: number; y: number }[]; aimAt: XY; power: () => number; spin: ApiSpin }): Promise<boolean> {
        const gameState = this.host.getGameState();
        this.host.setUpTrial?.(balls);
        const shown = (): boolean => gameState.trial === 'shown' && gameState.currentGameState.shooting;
        if (!shown()) {
            return false;
        }
        this.showShot({ aimAt, spin });
        await sleep(TRIAL_SHOW_FOR);
        if (shown()) {
            await this.feather(aimAt, power(), shown);
        }
        const game = this.host.findGame();
        if (!shown() || !game) {
            return false;
        }
        this.host.showAim(null);
        const speed = game.getCueBall().getPosition().createVectorTo(Point.create(aimAt.x, aimAt.y)).normalize(power() / 100 * game.getPhysics().getSetting('maxShotPower'));
        this.host.shotFired({ speed });
        return true;
    }

    /**
     * Before a shot the player tries the cue in other places, as people do (SNKR-76): a little off the aim, now and
     * then with another spin, sometimes back to the first idea; how often goes by the level and the difficulty.
     */
    private async rehearse(shot: ApiShot, player: number | undefined): Promise<void> {
        const level = this.levelOf(this.host.getGameState().currentPlayer);
        const tries = level && shot.difficulty ? rehearsals(level, shot.difficulty, this.random) : 0;
        if (!tries) {
            return;
        }
        const cueBall = xy(this.host.findGame()!.getCueBall().getPosition());
        const dx = shot.aimAt.x - cueBall.x;
        const dy = shot.aimAt.y - cueBall.y;
        let first: { degrees: number; spin: ApiShot['spin'] } | null = null;
        for (let attempt = 0; attempt < tries; attempt++) {
            if (this.checkTurn(player)) {
                return;
            }
            // back to the first try, or a direction 1 – 4° off the aim, now and then with another spin
            const back: boolean = first !== null && this.random() < 0.3;
            const degrees: number = first && back ? first.degrees : (this.random() < 0.5 ? -1 : 1) * (1 + 3 * this.random());
            const spin: ApiShot['spin'] = first && back
                ? first.spin
                : this.random() < 0.4
                    ? { forward: Math.max(-0.7, Math.min(0.7, (shot.spin?.forward ?? 0) + (this.random() - 0.5))), side: (this.random() - 0.5) * 0.6 }
                    : shot.spin;
            first ??= { degrees, spin };
            const angle = degrees * Math.PI / 180;
            this.showShot({
                aimAt: {
                    x: cueBall.x + dx * Math.cos(angle) - dy * Math.sin(angle),
                    y: cueBall.y + dx * Math.sin(angle) + dy * Math.cos(angle),
                },
                spin,
            });
            await sleep(REHEARSAL.hold + REHEARSAL.spread * this.random());
        }
    }

    /**
     * The cue goes back and forth at the cue ball a few times, then a backswing (longer for a stronger shot), a pause
     * and the strike; nothing is played. Stops early when the player may not play any more.
     */
    private async feather(aimAt: XY, power: number, goesOn = (): boolean => !this.checkTurn(undefined)): Promise<void> {
        const target = Point.create(aimAt.x, aimAt.y);
        const ghost = this.ghostOf(aimAt);
        const animate = async (from: number, to: number, ms: number): Promise<boolean> => {
            const frames = Math.max(1, Math.round(ms / FEATHER.frame));
            for (let frame = 1; frame <= frames; frame++) {
                if (!goesOn()) {
                    return false;
                }
                this.host.showAim(target, from + (to - from) * (1 - Math.cos(Math.PI * frame / frames)) / 2, ghost);
                await sleep(FEATHER.frame);
            }
            return true;
        };
        const length = FEATHER.length + FEATHER.lengthPerPower * power / 100;
        for (let stroke = 0; stroke < FEATHER.strokes; stroke++) {
            if (!await animate(0, length, FEATHER.stroke) || !await animate(length, 0, FEATHER.stroke)) {
                return;
            }
        }
        const back = FEATHER.back + FEATHER.backPerPower * power / 100;
        if (await animate(0, back, FEATHER.backswing)) {
            await sleep(FEATHER.pause);
            await animate(back, 0, FEATHER.strike);
        }
    }

    /**
     * Answers the open question with the option of the index.
     */
    choose(index: number, player?: number): ApiResult {
        const question = this.question();
        if (!question) {
            return fail('no question is open');
        }
        if (this.phase() === 'held') {
            return fail(HELD);
        }
        if (!Number.isInteger(index) || index < 0 || index >= question.options.length) {
            return fail(`choose an option 0 – ${question.options.length - 1}`);
        }
        if (player !== undefined && question.decider !== null && question.decider !== player) {
            return fail('the other player answers this question');
        }
        if (question.decider !== null && this.isHuman(question.decider)) {
            return fail('a human answers this question');
        }
        this.host.choose(index);
        return { ok: true };
    }

    /** Takes the extension of the shot clock (once per frame) */
    extendShotClock(player?: number): ApiResult {
        const check = this.checkTurn(player);
        if (check) {
            return check;
        }
        const gameState = this.host.getGameState();
        const clock = gameState.shotClock;
        if (!clock || !clock.extension || clock.extended[gameState.currentPlayer]) {
            return fail('no extension to take');
        }
        this.host.extendShotClock();
        return { ok: true };
    }

    /** The player at the table concedes the frame */
    concede(player?: number): ApiResult {
        const check = this.checkTurn(player);
        if (check) {
            return check;
        }
        this.host.gameCompleted(1 - this.host.getGameState().currentPlayer);
        return { ok: true };
    }

    /**
     * Plays the shots on copies of the balls (nothing changes on the table): what each of them would give without
     * the error of the player. At most MAX_SIMULATIONS shots, and as many as fit in SIMULATION_TIME. With the
     * levels set the player must be given, and the level gives how many shots it may simulate before one shot
     * (SNKR-65): the shots over that are left out (truncated), simulationsLeft says how many are left. A shot straight
     * into a ball that may not be hit first is not simulated and costs nothing (blocked, SNKR-159).
     */
    simulate(shots: SimulatedShot[], player?: number): ApiResult<{ results: (SimulationResult | BlockedShot)[]; truncated: boolean; simulationsLeft?: number }> {
        const game = this.host.findGame();
        const frameState = this.host.getFrameState();
        if (!game || !frameState) {
            return fail('no match is played');
        }
        let budget = Infinity;
        if (this.levels.some(level => level !== null)) {
            if (player !== 0 && player !== 1) {
                return fail('say which player simulates (player 0 or 1)');
            }
            const simulations = this.levelOf(player)?.simulations ?? 0;
            if (!simulations) {
                return fail('the level of the player does not let simulate shots');
            }
            budget = simulations - this.simulated[player];
            if (budget <= 0) {
                return fail(`no simulations left before this shot: the level gives ${simulations} a shot`);
            }
        }
        if (!Array.isArray(shots) || !shots.length || shots.length > MAX_SIMULATIONS) {
            return fail(`give 1 – ${MAX_SIMULATIONS} shots`);
        }
        const invalid = shots.findIndex(shot => this.checkShot(shot, shot?.cueBallAt) !== null);
        if (invalid >= 0) {
            return fail(`shot ${invalid}: ${this.checkShot(shots[invalid], shots[invalid].cueBallAt)!.error}`);
        }
        const gameState = this.host.getGameState();
        const scores: [number, number] = [gameState.players[0].score ?? 0, gameState.players[1].score ?? 0];
        const start = performance.now();
        const results: (SimulationResult | BlockedShot)[] = [];
        const blockers = this.illegalFirst(shots);
        let simulated = 0;
        for (const [index, shot] of shots.entries()) {
            const blocker = blockers[index];
            if (blocker !== null) {
                results.push({ blocked: true, firstTouched: blocker });
                continue;
            }
            if (simulated >= budget || simulated && performance.now() - start > SIMULATION_TIME) {
                break;
            }
            results.push(simulateShot(game, frameState, scores, shot));
            simulated++;
        }
        if (player === undefined || player === gameState.currentPlayer) {
            this.think(shots.slice(0, results.length));
        }
        if (budget === Infinity) {
            return { ok: true, results, truncated: results.length < shots.length };
        }
        this.simulated[player!] += simulated;
        return { ok: true, results, truncated: results.length < shots.length, simulationsLeft: budget - simulated };
    }

    // ---- what Claude says ----

    /**
     * A debug line, the plan of the game (drawn on the table), a comment of a player or the commentary of the
     * commentator of the match (SNKR-83: not a player, also of a match of people), as plain text.
     *
     * @param say a ball of the plan by its id or, in pool, by its number (SNKR-110); in the commentary the tags of what is
     * drawn at the words (see commentaryDrawing.ts)
     * @param player who says it (left out: the player at the table); not with the commentary
     * @returns notes: what of the commentary is not drawn and why
     */
    say(say: Omit<ApiSay, 'plan'> & { plan?: ApiPlanStepAsked[] }, player?: number): ApiResult<{ message: ApiMessage; notes?: string[] }> {
        const commentary = say?.kind === 'commentary';
        const speaker = commentary ? null : player ?? this.host.getGameState().currentPlayer;
        if (speaker !== null && speaker !== 0 && speaker !== 1) {
            return fail('player is 0 or 1');
        }
        const checked = this.checkSay(say);
        if ('error' in checked) {
            return fail(checked.error);
        }
        const now = Date.now();
        this.messages.expire(now);
        const game = this.host.findGame();
        const read = commentary && game ? readCommentary(checked.text, lineScene(game), this.serializeBalls(game, null).map(ballName)) : null;
        if (read && !read.text.trim()) {
            return fail('no words: only what is drawn');
        }
        const why = read && read.drawings.length ? this.whyNotDrawn() : null;
        const notes = [...read?.problems ?? [], ...(why ? [why] : [])];
        const message = this.messages.add(read ? { ...checked, text: read.text } : checked, speaker, now, why ? [] : read?.drawings);
        this.emit({ type: 'said', message });
        // with the tags: a replay draws them again
        this.recorder?.said({ player: speaker, kind: message.kind, text: checked.text, ...(message.plan ? { plan: message.plan } : {}) });
        return { ok: true, message, ...(notes.length ? { notes } : {}) };
    }

    /**
     * The commentator draws only in the turn of Claude, in that of a human it would be a hint (a replay is nobody's turn),
     * and not while the balls roll; null: it may draw
     */
    private whyNotDrawn(): string | null {
        const { replay, seats, currentPlayer, currentGameState } = this.host.getGameState();
        if (currentGameState.playing || !currentGameState.shooting) {
            return 'nothing is drawn while the balls roll';
        }
        return replay || isClaudeSeat(seats[currentPlayer]) ? null : 'nothing is drawn in the turn of a human';
    }

    /** The voice of the commentator has come to the character of the words: what belongs there is drawn (SNKR-158) */
    commentaryHeard(message: Readonly<ApiMessage>, character: number): void {
        if (this.isDrawn(message)) {
            this.pen.heard(toRaw(message), character, performance.now());
        }
    }

    /** The words are over: the drawing gives way to the thinking of Claude, or stays till the shot (the settings) */
    commentaryEnded(message: Readonly<ApiMessage>): void {
        if (this.isDrawn(message)) {
            this.pen.ended(toRaw(message), displaySettings.commentary === 'commentator', performance.now());
        }
    }

    /** Not what was said about the balls before the last shot */
    private isDrawn(message: Readonly<ApiMessage>): boolean {
        return !!message.drawings && message.id > this.playedMessage && displaySettings.commentary !== 'thinking' && this.whyNotDrawn() === null;
    }

    /** The recorded games, the newest last (SNKR-61; a tool for the tests, not for playing) */
    records(): ApiResult<{ records: RecordInfo[] }> {
        return this.recorder ? { ok: true, records: this.recorder.list() } : fail('the games are not recorded here');
    }

    /**
     * Sets the balls up for a test (SNKR-61; not for playing): the balls given go there, the others are potted, the
     * player plays from the position; the state of the rules is the one now with the player, no break, no cue ball in
     * hand, no push out, the lowest ball on (rotation), changed by `state` when given. The score and frames stay.
     * A ball is given by its id or by its number (pool; the ids follow the rack, they change with every new rack),
     * `number: 0` the cue ball.
     */
    setUp(setup: { balls: { id?: number; number?: number; x: number; y: number }[]; player: number; state?: Record<string, unknown> }): ApiResult<{ state: ApiState }> {
        const snapshot = this.host.snapshot?.() ?? null;
        const game = this.host.findGame();
        if (!snapshot || !game || !this.host.restore) {
            return fail('no game to set up (or the balls are rolling)');
        }
        if (setup?.player !== 0 && setup?.player !== 1) {
            return fail('player is 0 or 1');
        }
        const all = game.getBallSet().map(ball => ball);
        const cueId = all.indexOf(game.getCueBall());
        const idOf = (ball: { id?: number; number?: number }): number => ball.number === undefined
            ? Number(ball.id)
            : ball.number === 0 ? cueId : all.findIndex(each => each !== game.getCueBall() && each.getBallNumber() === ball.number);
        const given = (Array.isArray(setup.balls) ? setup.balls : []).map(ball => ({ ...ball, id: idOf(ball) }));
        if (!given.some(ball => ball.id === cueId)) {
            return fail(`the cue ball (id ${cueId}) must be among the balls`);
        }
        for (const ball of given) {
            if (!Number.isInteger(ball.id) || ball.id < 0 || ball.id >= all.length || !isXY(ball)) {
                return fail(`a ball is { id: 0 – ${all.length - 1}, x, y } or { number, x, y } (0: the cue ball)`);
            }
            const touching = given.find(other => other !== ball && Math.hypot(other.x - ball.x, other.y - ball.y) < all[ball.id].getBallRadius() + all[other.id].getBallRadius() - EPSILON);
            if (touching) {
                return fail(`the balls ${ball.id} and ${touching.id} overlap`);
            }
        }
        const balls = snapshot.balls.map((_, id) => {
            const place = given.find(ball => ball.id === id);
            return place ? { x: place.x, y: place.y, potted: false } : { ...snapshot.balls[id], potted: true };
        });
        const current = snapshot.state as unknown as Record<string, unknown>;
        const numbers = all.filter((ball, id) => !balls[id].potted && ball !== game.getCueBall()).map(ball => ball.getBallNumber()).filter((number): number is number => number !== null);
        const state = {
            ...current,
            player: setup.player,
            ...('isBreak' in current ? { isBreak: false } : {}),
            ...('inHand' in current ? { inHand: null } : {}),
            ...('pushOutAllowed' in current ? { pushOutAllowed: false } : {}),
            ...(typeof current.ballOn === 'number' && numbers.length ? { ballOn: Math.min(...numbers) } : {}),
            ...(setup.state ?? {}),
        } as unknown as FrameState;
        const error = this.host.restore({ ...snapshot, balls, state, inHand: false, breakScore: [0, 0] });
        return error ? fail(error) : { ok: true, state: this.getState() };
    }

    /** Sets the game up as it was before the shot n of a record (SNKR-61; not for playing) */
    restoreRecord(id: string, n: number): ApiResult<{ state: ApiState }> {
        const entry = this.recorder?.load(String(id))?.entries.find(each => each.n === n);
        if (!entry) {
            return fail(`no shot ${n} in the record ${String(id)}: see records`);
        }
        // restore gives null when it set the game up
        const error = this.host.restore ? this.host.restore(entry.before) : 'the game cannot be set up here';
        return error ? fail(error) : { ok: true, state: this.getState() };
    }

    /**
     * Plays a record again (SNKR-61; not for playing): the record (a GameRecord, or a match of the series { record })
     * or the id of a record kept here, in the game open with the game, the rules, the table and the reds of the record.
     * The first position is set up at once; nobody plays and nothing is recorded until the replay ends.
     */
    replay(source: { id?: string; record?: unknown }, options: ReplayOptions = {}): ApiResult<{ replay: ReplayState }> {
        const record = this.replaySource(source);
        if (typeof record === 'string') {
            return fail(record);
        }
        if (options.commentary !== undefined && !REPLAY_COMMENTARIES.includes(options.commentary)) {
            return fail(`the commentary is one of ${REPLAY_COMMENTARIES.join(', ')}`);
        }
        const { restore } = this.host;
        if (!restore) {
            return fail('the game cannot be set up here');
        }
        this.replaying?.stop();
        const error = restore.call(this.host, firstPosition(record));
        if (error) {
            return fail(error);
        }
        const gameState = this.host.getGameState();
        const replay = new RecordReplay({ ...this.replayHost(), restore: snapshot => restore.call(this.host, snapshot) }, (say, player) => void this.say(say, player), record, options);
        this.replaying = replay;
        gameState.replay = replay.state;
        if (this.recorder) {
            this.recorder.paused = true;
        }
        void replay.play().then(failed => {
            if (failed) {
                console.warn(`Snookr replay: ${failed}`);
            }
            if (this.replaying === replay) {
                this.replaying = null;
                gameState.replay = null;
                if (this.recorder) {
                    this.recorder.paused = false;
                }
            }
        });
        return { ok: true, replay: replay.state };
    }

    /**
     * Plays a record again (see replay) after the game of the record is opened (the page goes to its address, the
     * players are humans: nobody plays during the replay); waits until the game is loaded.
     */
    async openReplay(source: { id?: string; record?: unknown }, options: ReplayOptions = {}): Promise<ApiResult<{ replay: ReplayState }>> {
        const record = this.replaySource(source);
        if (typeof record === 'string') {
            return fail(record);
        }
        if (!this.host.restore) {
            return fail('the game cannot be set up here');
        }
        this.replaying?.stop();
        this.openingReplay = true;
        try {
            await this.gameOpener?.(firstPosition(record));
            const deadline = Date.now() + REPLAY_OPEN_TIME;
            for (;;) {
                const result = this.replay({ record }, options);
                // the record is a good one, so an error means that its game is not ready yet
                if (result.ok || Date.now() > deadline) {
                    return result;
                }
                await new Promise(resolve => setTimeout(resolve, 100));
            }
        } finally {
            this.openingReplay = false;
            this.observe();
        }
    }

    /**
     * The shots of the record in words, for the one who writes its commentary (SNKR-185); the record is open for its
     * replay and waits at the first shot, where the table is again afterwards.
     */
    matchScript(record: GameRecord): ApiResult<{ shots: ScriptShot[] }> {
        const { restore } = this.host;
        if (!restore || !this.replaying?.state.paused) {
            return fail('open the record for its replay first, paused');
        }
        const entries = record.entries.filter(({ shot }) => shot);
        const shots: ScriptShot[] = [];
        const pace = loadStepsPerSecond();
        const tuning = getPhysicsTuning();
        try {
            for (const [index, entry] of entries.entries()) {
                // the moments of the shot on the table as it was
                tunePhysics(tuningOf(record, entry.n) ?? DEFAULT_TUNING);
                const error = restore.call(this.host, entry.before);
                const game = this.host.findGame();
                if (error || !game) {
                    return fail(`shot ${entry.n}: ${error ?? 'no game'}`);
                }
                shots.push(scriptShot(game, this.getState(), entry, entries[index + 1], pace));
            }
        } finally {
            tunePhysics(tuning);
        }
        restore.call(this.host, firstPosition(record));
        return { ok: true, shots };
    }

    /**
     * How the game of a record is opened for its replay (the router of the page); left out: the game must be open
     * already.
     */
    setGameOpener(open: (position: GameSnapshot) => Promise<void>): void {
        this.gameOpener = open;
    }

    private replaySource(source: { id?: string; record?: unknown }): ReplayRecord | string {
        if (source?.id !== undefined) {
            const kept = this.recorder?.load(String(source.id));
            return kept ? readReplayFile(kept) : `no record ${String(source.id)}: see records`;
        }
        return readReplayFile(source?.record);
    }

    /** The replay now, for the page (reactive; null: none) */
    replayState(): ReplayState | null {
        return this.host.getGameState().replay;
    }

    /** Pauses, resumes or stops the replay (SNKR-61); status: how it goes (null: no replay) */
    replayControl(action: 'pause' | 'resume' | 'toggle' | 'stop' | 'status'): ApiResult<{ replay: ReplayState | null }> {
        const replay = this.replaying;
        if (!['pause', 'resume', 'toggle', 'stop', 'status'].includes(action)) {
            return fail('the action is pause, resume, toggle, stop or status');
        }
        if (replay && action !== 'status') {
            replay[action]();
        }
        return { ok: true, replay: replay && !replay.done ? replay.state : null };
    }

    /** The record of a game: before every shot the game, what the players said, the shot and its result */
    record(id: string): ApiResult<{ record: GameRecord }> {
        const record = this.recorder?.load(String(id)) ?? null;
        return record ? { ok: true, record } : fail(`no record ${String(id)}: see records`);
    }

    /** The last words of the commentator of the match (reactive), for its voice in the page */
    commentary(): Readonly<ApiMessage> | null {
        return this.messages.state.commentary;
    }

    /** The messages now (the log, the plan and the comment of each player) */
    getMessages(): ClaudeMessagesState {
        this.messages.expire(Date.now());
        return this.messages.state;
    }

    private checkSay(say: Omit<ApiSay, 'plan'> & { plan?: ApiPlanStepAsked[] }): ApiSay | { error: string } {
        if (typeof say !== 'object' || say === null || !SAY_KINDS.includes(say.kind)) {
            return { error: `kind is one of ${SAY_KINDS.join(', ')}` };
        }
        if (typeof say.text !== 'string' || !say.text.trim() || say.text.length > MAX_TEXT) {
            return { error: `text: 1 – ${MAX_TEXT} characters` };
        }
        if (say.ttl !== undefined && (typeof say.ttl !== 'number' || !(say.ttl > 0) || say.ttl > MAX_TTL)) {
            return { error: `ttl: 1 – ${MAX_TTL} ms` };
        }
        const checked: ApiSay = { kind: say.kind, text: say.text, ...(say.ttl === undefined ? {} : { ttl: say.ttl }) };
        if (say.kind !== 'plan') {
            return say.plan === undefined && say.cuePath === undefined ? checked : { error: 'plan and cuePath only with the kind plan' };
        }
        if (!Array.isArray(say.plan) || !say.plan.length || say.plan.length > MAX_PLAN) {
            return { error: `plan: 1 – ${MAX_PLAN} steps` };
        }
        const game = this.host.findGame();
        if (!game) {
            return { error: 'no match is played' };
        }
        const balls = game.getBallSet().map(ball => ball);
        const objectBall = (id: unknown) => Number.isInteger(id) && balls[id as number] !== undefined && balls[id as number] !== game.getCueBall() && !balls[id as number].isPotted();
        const pockets = game.getTable().getTablePots().getPots().length;
        const plan: ApiSay['plan'] = [];
        for (const [index, step] of say.plan.entries()) {
            if (typeof step !== 'object' || step === null) {
                return { error: `plan ${index}: ball is the id of an object ball on the table` };
            }
            const numbered = step.number !== undefined;
            if (numbered && step.ball !== undefined) {
                return { error: `plan ${index}: ball (the id) or number (pool), not both` };
            }
            const ball = numbered ? this.idOfNumber(game, step.number) : step.ball;
            if (!objectBall(ball)) {
                return { error: numbered ? `plan ${index}: number is the number of an object ball on the table` : `plan ${index}: ball is the id of an object ball on the table` };
            }
            const via = numbered && Array.isArray(step.via) ? step.via.map(number => this.idOfNumber(game, number)) : step.via;
            if (step.pocket !== undefined && !(Number.isInteger(step.pocket) && step.pocket >= 0 && step.pocket < pockets)) {
                return { error: `plan ${index}: pocket is the id of a pocket (0 – ${pockets - 1})` };
            }
            if (step.cueBallAt !== undefined && !isXY(step.cueBallAt)) {
                return { error: `plan ${index}: cueBallAt needs the numbers x and y` };
            }
            if (step.kind !== undefined && !PLAN_KINDS.includes(step.kind)) {
                return { error: `plan ${index}: kind is one of ${PLAN_KINDS.join(', ')}` };
            }
            if (via !== undefined && (!Array.isArray(via) || !via.every(objectBall))) {
                return { error: `plan ${index}: via are the ${numbered ? 'numbers' : 'ids'} of object balls on the table` };
            }
            if (![step.rails, step.cueRails].every(rails => rails === undefined || (Array.isArray(rails) && rails.length <= MAX_RAILS && rails.every(rail => RAILS.includes(rail))))) {
                return { error: `plan ${index}: rails and cueRails are at most ${MAX_RAILS} rails of the table (${RAILS.join(', ')}), in order` };
            }
            plan.push({
                ball: ball as number,
                ...(step.pocket === undefined ? {} : { pocket: step.pocket }),
                ...(step.cueBallAt === undefined ? {} : { cueBallAt: { x: step.cueBallAt.x, y: step.cueBallAt.y } }),
                ...(step.kind === undefined ? {} : { kind: step.kind }),
                ...(via === undefined ? {} : { via: [...via] }),
                ...(step.rails === undefined ? {} : { rails: [...step.rails] }),
                ...(step.cueRails === undefined ? {} : { cueRails: [...step.cueRails] }),
            });
        }
        if (say.cuePath !== undefined && (!Array.isArray(say.cuePath) || say.cuePath.length > MAX_PATH || !say.cuePath.every(isXY))) {
            return { error: `cuePath: at most ${MAX_PATH} points x, y` };
        }
        return { ...checked, plan, ...(say.cuePath ? { cuePath: say.cuePath.map(point => ({ x: point.x, y: point.y })) } : {}) };
    }

    // ---- the events ----

    on(listener: (event: ApiEventWithSeq) => void): () => void {
        this.listeners.push(listener);
        return () => {
            const index = this.listeners.indexOf(listener);
            if (index >= 0) {
                this.listeners.splice(index, 1);
            }
        };
    }

    /** The events after the sequence number (the last EVENT_BUFFER are kept) */
    eventsSince(seq: number): ApiEventWithSeq[] {
        return this.events.filter(event => event.seq > seq);
    }

    private emit(event: ApiEvent): void {
        const numbered = { ...event, seq: ++this.seq } as ApiEventWithSeq;
        this.events.push(numbered);
        if (this.events.length > EVENT_BUFFER) {
            this.events.shift();
        }
        this.listeners.forEach(listener => listener(numbered));
    }

    /**
     * The reactive state changed: a new turn, a question or the end of the match is told once.
     */
    private observe(): void {
        const gameState = this.host.getGameState();
        this.messages.playerAt(gameState.currentPlayer);
        if (this.phase() === 'held') {
            // the turn and the question are told again when Claude may play (SNKR-153)
            this.lastTurnKey = '';
            this.lastQuestion = null;
            return;
        }
        const question = gameState.choice;
        if (question && toRaw(question) !== this.lastQuestion) {
            this.lastQuestion = toRaw(question);
            this.lastTurnKey = '';
            this.emit({ type: 'question', question: this.question()! });
            return;
        }
        if (!question) {
            this.lastQuestion = null;
        }
        if (gameState.winner !== null) {
            const key = `over:${gameState.winner}`;
            if (key !== this.lastTurnKey) {
                this.lastTurnKey = key;
                this.emit({ type: 'matchOver', winner: gameState.winner });
            }
            return;
        }
        const phase = this.phase();
        if (phase === 'aiming' || phase === 'inHand') {
            if (this.openingReplay) {
                // told once the replay is there: the commentator of a match would come and talk to the waiting table
                this.lastTurnKey = '';
                return;
            }
            const key = `${gameState.currentPlayer}:${phase}`;
            if (key !== this.lastTurnKey) {
                this.lastTurnKey = key;
                this.inMatch = true;
                const level = this.levelOf(gameState.currentPlayer);
                this.emit({ type: 'turn', player: gameState.currentPlayer, phase, level: level?.id ?? null, planDepth: level?.planDepth ?? null, simulations: level?.simulations ?? null });
                if (phase === 'aiming') {
                    this.lookAtBallsOn();
                }
            }
        } else {
            this.lastTurnKey = '';
            if (phase === 'idle' && this.inMatch) {
                this.inMatch = false;
                this.emit({ type: 'matchLeft' });
            }
        }
    }

    // ---- helpers ----

    /** The game for the replay: the methods of the host bound to it */
    private replayHost(): Omit<ReplayHost, 'restore'> {
        const { host } = this;
        return {
            findGame: () => host.findGame(),
            getGameState: () => host.getGameState(),
            placeCueBall: position => host.placeCueBall(position),
            setCall: call => host.setCall(call),
            showAim: (target, pull) => host.showAim(target, pull, target && this.ghostOf(xy(target))),
            shotFired: data => host.shotFired(data),
        };
    }

    private phase(): ApiPhase {
        const gameState = this.host.getGameState();
        const { playing, shooting, settingCueBall } = gameState.currentGameState;
        if (!this.host.findGame() || gameState.game === null) {
            return 'idle';
        }
        if (gameState.winner !== null) {
            return 'over';
        }
        if (gameState.trial || claudeWaits(gameState)) {
            return 'held';
        }
        if (gameState.choice) {
            return 'question';
        }
        if (playing) {
            return 'rolling';
        }
        if (settingCueBall) {
            return 'inHand';
        }
        return shooting ? 'aiming' : 'waiting';
    }

    private question(): ApiQuestion | null {
        const choice = this.host.getGameState().choice;
        return choice ? { title: choice.title, description: choice.description, options: [...choice.options], decider: choice.decider ?? null } : null;
    }

    /**
     * Why the player cannot play now (null: may play).
     */
    private checkTurn(player: number | undefined): { ok: false; error: string } | null {
        const gameState = this.host.getGameState();
        const phase = this.phase();
        if (phase === 'idle') {
            return fail('no match is played');
        }
        if (phase === 'held') {
            return fail(HELD);
        }
        if (phase !== 'aiming' && phase !== 'inHand') {
            return fail(`the player cannot play now (${phase})`);
        }
        if (player !== undefined && player !== gameState.currentPlayer) {
            return fail(`it is the turn of the player ${gameState.currentPlayer}`);
        }
        if (this.isHuman(gameState.currentPlayer)) {
            return fail('a human plays now');
        }
        return null;
    }

    /**
     * A human plays for the player in a match with Claude (Claude does not play for the people). Without any level
     * set (people only, or the console) the API plays for anybody.
     */
    private isHuman(player: number): boolean {
        return this.levels.some(level => level !== null) && this.levels[player] === null;
    }

    /**
     * @param from where the cue ball is put before the shot (simulations); the cue ball of the table otherwise
     */
    private checkShot(shot: ApiShot, from?: XY): { ok: false; error: string } | null {
        const game = this.host.findGame()!;
        if (typeof shot !== 'object' || shot === null || !isXY(shot.aimAt)) {
            return fail('aimAt needs the numbers x and y');
        }
        if (from !== undefined && !isXY(from)) {
            return fail('cueBallAt needs the numbers x and y');
        }
        const cueBall = from ? Point.create(from.x, from.y) : game.getCueBall().getPosition();
        if (cueBall.getDistance(Point.create(shot.aimAt.x, shot.aimAt.y)) < EPSILON) {
            return fail('aimAt is the cue ball itself');
        }
        if (typeof shot.power !== 'number' || !(shot.power > 0) || shot.power > 100) {
            return fail('power is 0 – 100 (% of the strongest shot)');
        }
        const spin = shot.spin;
        if (spin !== undefined && (!Number.isFinite(spin.forward) || !Number.isFinite(spin.side) || spin.forward ** 2 + spin.side ** 2 > 1 + EPSILON)) {
            return fail('spin: forward and side, forward² + side² ≤ 1');
        }
        if (shot.difficulty !== undefined && !(typeof shot.difficulty === 'number' && shot.difficulty >= 0 && shot.difficulty <= 1)) {
            return fail('difficulty is 0 – 1');
        }
        return null;
    }

    private setSpin(spin: ApiShot['spin']): { forward: number; side: number } {
        const spinPower = this.host.getGameState().spinPower;
        spinPower.setPower(spin?.forward ?? 0, spin?.side ?? 0);
        return { forward: spinPower.getForwardSpinPower(), side: spinPower.getSideSpinPower() };
    }

    /** The id of the object ball with the number (pool; SNKR-110), -1 when there is none */
    private idOfNumber(game: SnookrGame, number: unknown): number {
        return Number.isInteger(number) && number !== 0
            ? game.getBallSet().map(ball => ball).findIndex(ball => ball !== game.getCueBall() && ball.getBallNumber() === number)
            : -1;
    }

    private ballIds(game: SnookrGame): Map<SnookrBall, number> {
        return new Map(game.getBallSet().map((ball, index) => [ball, index]));
    }

    private serializeBalls(game: SnookrGame, frameState: FrameState | null): ApiBall[] {
        const cueBall = game.getCueBall();
        return game.getBallSet().map((ball, index) => ({
            id: index,
            type: ball.getBallType(),
            number: ball.getBallNumber(),
            x: ball.getPosition().getX(),
            y: ball.getPosition().getY(),
            radius: ball.getBallRadius(),
            potted: ball.isPotted(),
            legalFirst: !!frameState && ball !== cueBall && !ball.isPotted() && game.getRuleset().isBallOn(frameState, ball),
        }));
    }

    private serializeCall(game: SnookrGame, call: ShotCall<SnookrBall> | null): ApiCall | null {
        if (!call) {
            return null;
        }
        const ids = this.ballIds(game);
        return {
            ball: call.ball ? ids.get(toRaw(call.ball)) : undefined,
            pocket: call.pocket,
            rails: call.rails ? [...call.rails] : undefined,
            safety: call.safety,
            pushOut: call.pushOut,
        };
    }

    private shotCompletedEvent(shot: Shot, outcome: ShotOutcome<FrameState>, player: number, executed: ApiExecutedShot | null): ApiEvent {
        const game = this.host.findGame()!;
        const ids = this.ballIds(game);
        const id = (ball: Ball | null): number | null => ball ? ids.get(toRaw(ball) as SnookrBall) ?? null : null;
        const message = outcome.message;
        return {
            type: 'shotCompleted',
            player,
            executed,
            potted: shot.getBallsPotted().map(ball => id(ball)).filter((each): each is number => each !== null),
            firstTouched: id(shot.getFirstTouched()),
            points: [...outcome.points],
            foul: isFoulMessage(message),
            message: message ? withBallIds(message, ids) as ApiRulesMessage : null,
            winner: outcome.winner,
        };
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function fail(error: string): { ok: false; error: string } {
    return { ok: false, error };
}

function xy(point: Point): XY {
    return { x: point.getX(), y: point.getY() };
}

function points(way: readonly XY[]): Point[] {
    return way.map(({ x, y }) => Point.create(x, y));
}

function isXY(value: unknown): value is XY {
    return typeof value === 'object' && value !== null && Number.isFinite((value as XY).x) && Number.isFinite((value as XY).y);
}

/**
 * The data of the rules with the balls of the game as their ids.
 */
function withBallIds(value: unknown, ids: Map<SnookrBall, number>): unknown {
    if (Array.isArray(value)) {
        return value.map(each => withBallIds(each, ids));
    }
    if (typeof value === 'object' && value !== null) {
        const ball = ids.get(toRaw(value) as SnookrBall);
        if (ball !== undefined) {
            return ball;
        }
        return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, withBallIds(each, ids)]));
    }
    return value;
}
