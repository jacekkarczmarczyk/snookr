import { markRaw, reactive, toRaw, watch } from 'vue';
import { Point } from '../math/Point';
import type { ReplayState } from '../match/gameState';
import type { PlayerApiHost } from '../match/PlayerApiHost';
import type { ClaudeConnection } from '../players/seats';
import { railLines } from '../table/poolTable';
import { isCallMissing } from '../match/calling';
import { displaySettings } from '../match/displaySettings';
import { thoughtTime } from '../drawing/thoughtPainter';
import { claudeWaits, isClaudeSeat, seatParam } from '../players/seats';
import { ClaudeMessages } from './ClaudeMessages';
import type { ClaudeMessagesState } from './ClaudeMessages';
import { ballName, readCommentary } from '../commentary/commentaryDrawing';
import { castNow } from '../commentary/commentatorSettings';
import { commentatorStatus } from '../commentary/commentatorVoice';
import { CommentatorPen } from '../commentary/CommentatorPen';
import { CueThoughts } from './CueThoughts';
import type { CueThought } from './CueThoughts';
import { bridgeTroubleOf } from '../shots/cueBridge';
import { eyeError, nearCutErrorOf, turnShot } from './eyeError';
import { CLAUDE_LEVEL_IDS, executeShot, isClaudeLevelId, rehearsals, seededRandom } from '../players/levels';
import type { ClaudeLevel, ClaudeLevelId } from '../players/levels';
import { claudePlayer, headLevel, LEVEL_TRAITS } from '../players/traits';
import type { ClaudeTraits } from '../players/traits';
import type { GameRecord, GameRecorder, GameSnapshot, RecordInfo } from '../match/gameRecord';
import type { ReplayOptions } from '../replay/recordReplay';
import { firstContact, stepLines } from '../shots/shotLines';
import { ghostOf, lineScene, serializeTable, THOUGHT_POWER, thoughtWays } from '../shots/thoughtWays';
import type { ThoughtWays } from '../shots/thoughtWays';
import { simulateShot } from '../shots/simulateShot';
import type { ScriptShot } from '../replay/matchScript';
import { describeMatch } from '../match/matchFacts';
import type { DescribedMatch } from '../commentary/rulesOfGames';
import { describeBalls, describeOptions, placesOf } from '../commentary/tableFacts';
import type { BlockedShot, SimulatedShot, SimulationResult } from '../shots/simulateShot';
import type { ApiClaudePlayer, ApiEvent, ApiEventWithSeq, ApiExecutedShot, ApiMessage, ApiPhase, ApiPlanStepAsked, ApiQuestion, ApiResult, ApiSay, ApiShot, ApiSpin, ApiState, XY } from '../api/types';
import { courseOf, fail, idOfNumber, isXY, points, serializeBalls, serializeCall, shotCompletedEvent, xy } from './apiData';
import type { ApiFailure } from './apiData';
import { checkSay, checkShot } from './checkCommands';
import { feather, rehearse, sleep } from './cueShow';
import { RecordsApi } from './RecordsApi';
import type { RecordSource, ReplayAction, SetUp } from './RecordsApi';

declare global {
    interface Window {
        /** The API of the game when Claude can be connected with the page (see main.ts) */
        snookr?: PlayerApi;
    }
}

/** How long the aim is shown before the shot when the player does not say (ms) */
const DEFAULT_SHOW_FOR = 1000;

/** How long a shot waits at most for the commentator to end the sentence (SNKR-175), and how often it listens (ms) */
const HEAR_OUT = 6000;
const HEAR_OUT_STEP = 100;

/** How long a test shot stands before the cue feathers (SNKR-190, ms) */
const TRIAL_SHOW_FOR = 1000;

/** So many of the nearest balls on the cue looks at while Claude has not tried anything yet (SNKR-140) */
const FIRST_LOOKS = 3;

/** How many events are kept for the players who ask for the ones they missed */
const EVENT_BUFFER = 500;

/** The answer to a command while the players hold Claude back (SNKR-153); scripts/claude.mjs knows it and waits */
const HELD = 'Claude is held back: the turn is told again when it may play';

/** The most shots of one simulate call */
const MAX_SIMULATIONS = 200;

/**
 * How long one simulate call may take (ms); the shots after that are left out (truncated). A shot on the full
 * snooker table takes ~16 – 22 ms (Node, 22 balls), so ~150 shots fit, and the bridge waits 5 s for the answer.
 */
const SIMULATION_TIME = 3000;

/**
 * The game for a player outside of the page (Claude): the state as plain JSON, the commands of the player at the
 * table, the events. A command of a player whose turn it is not, or with wrong data, changes nothing and says why.
 *
 * @see types.ts for the units and the axes
 */
export class PlayerApi {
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
    /** How the balls went in the last shot, for the commentator (see describe) */
    private course: string[] = [];
    /** What Claude says (see say): the plan is drawn on the table, the commentary read aloud */
    private readonly messages = new ClaudeMessages();
    private readonly pen: CommentatorPen;
    private planTimer: ReturnType<typeof setTimeout> | undefined;
    /** The last message before the last shot: a plan up to it is played, off the table for good (SNKR-144) */
    private playedMessage = 0;
    /** The records of the matches and their replays (SNKR-61) */
    private readonly recordsApi: RecordsApi;
    /** The cue shows what Claude tries while it thinks (SNKR-140) */
    private readonly thoughts: CueThoughts;
    /** Where the balls go in the shots it thinks about */
    private readonly thoughtWays = new WeakMap<CueThought, ThoughtWays>();

    /**
     * @param recorder records the games (SNKR-61): told what the players say and shoot
     */
    constructor(private readonly host: PlayerApiHost, private readonly recorder: GameRecorder | null = null) {
        this.recordsApi = new RecordsApi(host, recorder, {
            say: (say, player) => void this.say(say, player),
            getState: () => this.getState(),
            ghostOf: aimAt => this.ghostOf(aimAt),
            opened: () => this.observe(),
        });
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
            this.course = courseOf(host.findGame()!, shot);
            this.emit(shotCompletedEvent(host.findGame()!, shot, outcome, player, this.executed));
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
        const legal = serializeBalls(game, this.host.getFrameState()).map(ball => ball.legalFirst);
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
        const balls = game ? serializeBalls(game, frameState) : [];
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
                callRequired: displaySettings.mustCall && !!gameState.callOptions,
                pushOutAllowed: gameState.pushOutAllowed,
                call: game ? serializeCall(game, gameState.call) : null,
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

    /**
     * The table in words for the commentator (SNKR-158): the balls and, in the turn of Claude, what it may play; the match:
     * its rules and how it is set up (SNKR-213); course: how the balls went in the last shot (SNKR-176); commentators: who
     * was chosen to commentate, by the names of their files in the skill, and whether they draw (SNKR-173)
     */
    describe(): ApiResult<{ balls: string; options: string[]; places: Record<string, string>; course: string[]; match: DescribedMatch; commentators: { styles: string[]; draws: boolean } }> {
        const state = this.getState();
        const { breaks, clock } = this.host.getGameState();
        const { who, draws } = castNow();
        const commentators = { styles: who.map(({ commentator }) => commentator.id), draws };
        return state.table && state.game
            ? { ok: true, commentators, balls: describeBalls(state), options: describeOptions(state), places: placesOf(state), course: this.course, match: describeMatch({ ...state.game, game: state.game.name, raceTo: state.raceTo, breaks, clock }) }
            : fail('no match is played');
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
        const id = call.number === undefined ? call.ball : idOfNumber(game, call.number);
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
        const check = this.checkTurn(player) ?? this.checkShotNow({ ...shot, power: 1 });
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
        const check = this.checkTurn(player) ?? shots.map(shot => this.checkShotNow({ ...shot, power: shot?.power ?? THOUGHT_POWER }, shot?.cueBallAt)).find(Boolean);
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
        const looks = serializeBalls(game, this.host.getFrameState())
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
        const check = this.checkTurn(player) ?? this.checkShotNow(shot) ?? this.checkCall();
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

    /** With the option of the players nothing is played before the declaration the rules ask for (SNKR-155) */
    private checkCall(): ReturnType<typeof fail> | null {
        const gameState = this.host.getGameState();
        const { callOptions } = gameState;
        if (!callOptions || !isCallMissing(gameState)) {
            return null;
        }
        if (callOptions.pocketChoice) {
            return fail(`the players must declare here: choose your pocket first, one of ${callOptions.pocketChoice.join(', ')} (call)`);
        }
        if (!callOptions.pocket) {
            return fail('the players must declare here: nominate the ball first (call)');
        }
        return fail(`the players must declare here: the ball${callOptions.rails ? ', the pocket and the rails' : ' and the pocket'} first (call)${callOptions.safety ? ', or a safety' : ', also when you play safe'}`);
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
            await this.hearOut(player);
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
        // the eye aims off cushions and at near cuts a little wrong, then the hand plays it a little wrong
        const aimed = level?.eyeSigma ? turnShot(xy(cueBall), asked, eyeError(game, asked, level.eyeSigma, this.random) + nearCutErrorOf(game, asked, level.eyeSigma, this.random)) : asked;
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
     * The commentator talks about the balls as they lie and draws on them: the shot waits till the sentence said now is
     * over, a few seconds at most (SNKR-175). Not for the words that wait after it: they come late anyway.
     */
    private async hearOut(player: number | undefined): Promise<void> {
        const gameState = this.host.getGameState();
        const said = commentatorStatus().speaking?.text;
        try {
            for (let waited = 0; said !== undefined && waited < HEAR_OUT && commentatorStatus().speaking?.text === said && !this.checkTurn(player); waited += HEAR_OUT_STEP) {
                gameState.claudeListens = true;
                await sleep(HEAR_OUT_STEP);
            }
        } finally {
            gameState.claudeListens = false;
        }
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
        await rehearse(shot, xy(this.host.findGame()!.getCueBall().getPosition()), tries, {
            random: () => this.random(),
            show: each => this.showShot(each),
            goesOn: () => !this.checkTurn(player),
        });
    }

    /**
     * The cue goes back and forth at the cue ball a few times, then a backswing (longer for a stronger shot), a pause
     * and the strike; nothing is played. Stops early when the player may not play any more.
     */
    private async feather(aimAt: XY, power: number, goesOn = (): boolean => !this.checkTurn(undefined)): Promise<void> {
        const target = Point.create(aimAt.x, aimAt.y);
        const ghost = this.ghostOf(aimAt);
        await feather(power, pull => this.host.showAim(target, pull, ghost), goesOn);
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
        const invalid = shots.findIndex(shot => this.checkShotNow(shot, shot?.cueBallAt) !== null);
        if (invalid >= 0) {
            return fail(`shot ${invalid}: ${this.checkShotNow(shots[invalid], shots[invalid].cueBallAt)!.error}`);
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
        const checked = checkSay(say, this.host.findGame());
        if ('error' in checked) {
            return fail(checked.error);
        }
        const now = Date.now();
        this.messages.expire(now);
        const game = this.host.findGame();
        const read = commentary && game ? readCommentary(checked.text, lineScene(game), serializeBalls(game, null).map(ballName)) : null;
        if (read && !read.text.trim()) {
            return fail('no words: only what is drawn');
        }
        const by = commentary ? checked.by ?? castNow().who.map(({ commentator }) => commentator.id) : undefined;
        const why = read && read.drawings.length ? this.whyNotDrawn() : null;
        const notes = [...read?.problems ?? [], ...(why ? [why] : [])];
        const message = this.messages.add({ ...checked, ...(read ? { text: read.text } : {}), ...(by ? { by } : {}) }, speaker, now, why ? [] : read?.drawings, read?.turns);
        this.emit({ type: 'said', message });
        // with the tags: a replay draws them again
        this.recorder?.said({ player: speaker, kind: message.kind, text: checked.text, ...(message.plan ? { plan: message.plan } : {}), ...(by ? { by } : {}) });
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
        if (!replay && !castNow().draws) {
            return 'the drawing is turned off';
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

    /** The commentator has been turned off: its drawing goes with the voice (SNKR-210) */
    commentarySilenced(): void {
        this.pen.clear();
    }

    /** Not what was said about the balls before the last shot */
    private isDrawn(message: Readonly<ApiMessage>): boolean {
        return !!message.drawings && message.id > this.playedMessage && displaySettings.commentary !== 'thinking' && this.whyNotDrawn() === null;
    }

    // ---- the records and the replays (see RecordsApi; not for playing) ----

    records(): ApiResult<{ records: RecordInfo[] }> {
        return this.recordsApi.records();
    }

    record(id: string): ApiResult<{ record: GameRecord }> {
        return this.recordsApi.record(id);
    }

    setUp(setup: SetUp): ApiResult<{ state: ApiState }> {
        return this.recordsApi.setUp(setup);
    }

    restoreRecord(id: string, n: number): ApiResult<{ state: ApiState }> {
        return this.recordsApi.restoreRecord(id, n);
    }

    replay(source: RecordSource, options?: ReplayOptions): ApiResult<{ replay: ReplayState }> {
        return this.recordsApi.replay(source, options);
    }

    openReplay(source: RecordSource, options?: ReplayOptions): Promise<ApiResult<{ replay: ReplayState }>> {
        return this.recordsApi.openReplay(source, options);
    }

    matchScript(record: GameRecord): ApiResult<{ shots: ScriptShot[] }> {
        return this.recordsApi.matchScript(record);
    }

    setGameOpener(open: (position: GameSnapshot) => Promise<void>): void {
        this.recordsApi.setGameOpener(open);
    }

    replayState(): ReplayState | null {
        return this.recordsApi.replayState();
    }

    replayControl(action: ReplayAction): ApiResult<{ replay: ReplayState | null }> {
        return this.recordsApi.replayControl(action);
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
            if (this.recordsApi.isOpening()) {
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
    private checkTurn(player: number | undefined): ApiFailure | null {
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

    private checkShotNow(shot: ApiShot, from?: XY): ApiFailure | null {
        return checkShot(this.host.findGame()!, shot, from);
    }

    private setSpin(spin: ApiShot['spin']): { forward: number; side: number } {
        const spinPower = this.host.getGameState().spinPower;
        spinPower.setPower(spin?.forward ?? 0, spin?.side ?? 0);
        return { forward: spinPower.getForwardSpinPower(), side: spinPower.getSideSpinPower() };
    }

}
