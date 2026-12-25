import { markRaw, reactive, toRaw, watch } from 'vue';
import { bus } from '../bus';
import { DEFAULT_REDS, DEFAULT_TABLE, hasRedsOption, hasTableOption } from '../vue/snookrGames';
import { railsOf } from '../claude/cueBridge';
import { pocketMouths } from '../claude/pocketAim';
import type { PocketMouth } from '../claude/pocketAim';
import { AimPreview } from './AimPreview';
import type { AimShown } from './AimPreview';
import { LineArc } from './LineArc';
import { Point } from './Point';
import { isGoodSafety, isOffCushion, isTrickPot, NearMiss } from './crowdMoments';
import { CrowdReaction } from './crowdReaction';
import { SnookrAudioPlayer } from './SnookrAudioPlayer';
import { displaySettings, thinkingHidden } from './displaySettings';
import { commentatorLevel, crowdLevel, murmurLevel } from './soundSettings';
import { penLeft, penMoves } from '../drawing';
import type { PenMark, TableAppearance } from '../drawing';
import { cueLaunch } from './snookrCueLaunch';
import type { SnookrBall } from './SnookrBall';
import type { SnookrGame } from './SnookrGame';
import { SnookrGameConfigResolver } from './SnookrGameConfigResolver';
import { SnookrGameLoader } from './SnookrGameLoader';
import { SnookrGameStateManager } from './SnookrGameStateManager';
import { loadStepsPerSecond, SnookrPhysicsClock } from './snookrPhysicsClock';
import { SHOT_POWER_TO_SPEED } from './snookrRealPhysics';
import { getPoolVariant } from './snookrPoolGames';
import { isPoolTableSize, railAt, railLines } from './snookrPoolTable';
import { SnookrRenderer } from './SnookrRenderer';
import type { CallMarks, HeldCueBall, PlanOnTable, ThoughtOnTable } from './SnookrRenderer';
import { ghostBlur, strokeMiss } from './humanAccuracy';
import { claudeAway, claudeWaits, HUMAN, isClaudeSeat, seatAccuracy } from './seats';
import type { ClaudeConnection, Seat } from './seats';
import type { ReplayState } from '../claude/recordReplay';
import { snapshotOrder } from './gameRecord';
import type { FiredShot, GameSnapshot, ShotResult, SnapshotBall } from './gameRecord';
import { isFoulMessage, MatchStats, scoresPoints } from './matchStats';
import type { FrameStats, PlayerStats } from './matchStats';
import { BallSet, ShotRecorder, getPushedBall, getTouchingBalls, isSnookered, messageDecider } from '../rules';
import type { Shot } from '../rules';
import type { BoardNote, CallOptions, FrameState, RulesContext, Ruleset, ShotCall, ShotChoice, ShotClock, ShotJudgment, ShotOutcome } from '../rules';
import { SnookrTableController } from './SnookrTableController';
import type { CurrentGameState, MouseShot } from './SnookrTableController';
import { SpinPower } from './SpinPower';
import { Vector } from './Vector';
import { texts } from '../texts/i18n';
import { describeChoices, describeMessage } from '../texts/rulesTexts';
import type { RulesTextContext } from '../texts/rulesTexts';

export interface PlayerState {
    name: string;
    score?: number;
    breakValue?: number;
    framesWon?: number;
}

/**
 * Question shown in a dialog over the table, e.g. who plays next after a foul.
 */
export interface SnookrChoice {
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
    choice: SnookrChoice | null;
    /** What the player declared for the next shot (e.g. a push out), null when nothing */
    call: ShotCall<SnookrBall> | null;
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
    /**
     * The match stands while the players try the table (SNKR-190), see startTrial: free, a human may shoot; shown, the
     * cue is shown at a test shot; null: the match goes on
     */
    trial: 'free' | 'shown' | null;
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

/** Claude against Claude: how long a message with one option stays (ms) */
const CLAUDE_MESSAGE_TIME = 3000;
/** Claude against Claude: how long the end of a frame stays before the next frame (ms) */
const CLAUDE_FRAME_OVER_TIME = 8000;

/** A ball at rest, see placeBalls */
type BallPlace = Pick<SnapshotBall, 'x' | 'y' | 'potted'>;

export class SnookrController {
    private static gameId = 0;

    private readonly gameId: number;
    private readonly gameLoader = new SnookrGameLoader(new SnookrGameConfigResolver());
    private readonly tableRenderer = new SnookrRenderer();
    private readonly tableController = new SnookrTableController();
    private readonly audioPlayer = new SnookrAudioPlayer();
    private readonly crowd = new CrowdReaction();
    /** Watches the ball played for a pot missed by a fraction (SNKR-120); null: not on this shot */
    private nearMiss: NearMiss | null = null;
    /** The player shot out of a snooker; the crowd waits for a legal hit */
    private snookered = false;
    /** The pace of the physics, read once (a change in localStorage counts after a reload) */
    private readonly physicsClock = new SnookrPhysicsClock(loadStepsPerSecond());
    private readonly gameState: GameState;
    private snookr: SnookrGame | null = null;
    private stateManager!: SnookrGameStateManager;
    private breakingPlayer = 0;
    private choiceResolver: ((index: number) => void) | null = null;
    /** The undo question is open */
    private askingUndo = false;
    /** The interval counting the shot clock down */
    private clockTimer: number | null = null;
    /** The shot clock the players chose for the pool match (the rules may have their own, see startShotClock) */
    private matchClock: ShotClock | null = null;
    /** Seconds of the frame played on the frame clock */
    private frameElapsed = 0;
    /** The frame clock runs: from the opening stroke until the time is up */
    private frameClockRunning = false;
    /** Told about every shot when the balls stop (the API for the players outside of the page) */
    private readonly shotCompletedListeners: ((shot: Shot, outcome: ShotOutcome<FrameState>, player: number) => void)[] = [];
    private readonly frameCompletedListeners: ((winner: number) => void)[] = [];
    /** The last shot fired: only its frames go on (nextTimeFrame) */
    private rollingShot: ShotRecorder<SnookrBall> | null = null;
    /** The plan of a player outside of the page (Claude), see showPlan */
    private plan: PlanOnTable | null = null;
    /** The shot this player thinks about now, see showAim */
    private thought: ThoughtOnTable | null = null;
    /** What the commentator draws, see showPen */
    private pen: readonly PenMark[] = [];
    /** A repaint waits for the next frame */
    private repaintAsked = false;
    /** The place of the table on the page changes its size; one that has left the page has none */
    private readonly tableResize = new ResizeObserver(entries => entries.at(-1)!.contentRect.width > 0 && this.askRepaint());
    /** The shot a human aims shown as the thoughts of Claude (SNKR-170) */
    private readonly aimPreview = new AimPreview();
    /** Where the cue ball in hand is seen now, see showCueBall */
    private heldCueBall: HeldCueBall | null = null;
    /** Told about the game for the record (SNKR-61), see GameRecorder */
    private readonly positionListeners: ((snapshot: GameSnapshot) => void)[] = [];
    private readonly shotFiredListeners: ((shot: FiredShot) => void)[] = [];
    private readonly shotResultListeners: ((result: ShotResult) => void)[] = [];
    private readonly matchStartedListeners: (() => void)[] = [];
    /** The match is being set up: the game in the state is not the new one yet */
    private startingMatch = false;
    /** The match as it stood before the table was tried, see startTrial */
    private beforeTrial: { balls: BallPlace[]; currentGameState: CurrentGameState; call: ShotCall<SnookrBall> | null } | null = null;
    /** The statistics of the match, shot by shot (SNKR-91) */
    private matchStats = new MatchStats();

    constructor() {
        this.gameId = SnookrController.gameId = SnookrController.gameId + 1;
        this.tableController.onCueBallPositionChanged(this.setCueBallPosition.bind(this));
        this.tableController.onShotFired(this.shotFired.bind(this));
        this.tableRenderer.setRepaintCallback(() => this.repaint());

        this.audioPlayer.playBackgroundSilence();
        const defaultNames = texts().ui.defaultPlayerNames;
        this.gameState = reactive<GameState>({
            game: null,
            players: [{
                name: defaultNames[0]
            }, {
                name: defaultNames[1]
            }],
            seats: [HUMAN, HUMAN],
            spinPower: new SpinPower(),
            currentGameState: {
                playing: false,
                shooting: false,
                settingCueBall: false
            },
            notes: [[], []],
            currentPlayer: -1,
            raceTo: DEFAULT_RACE_TO,
            reds: DEFAULT_REDS,
            table: DEFAULT_TABLE,
            rules: '',
            clock: false,
            breaks: 'alternate',
            winner: null,
            frameOver: null,
            matchStats: null,
            choice: null,
            call: null,
            pushOutAllowed: false,
            callOptions: null,
            calling: false,
            shotClock: null,
            frameClock: null,
            muted: this.audioPlayer.isMuted(),
            claudeConnection: null,
            replay: null,
            claudeHeld: false,
            trial: null,
        }) as GameState;
        watch(() => this.gameState.muted, muted => this.audioPlayer.setMuted(muted));
        // the cue moves aside with the side spin (SNKR-138), whoever sets it
        watch(() => this.gameState.spinPower.getSideSpinPower(), () => this.repaint());
        watch(() => [displaySettings.plan, displaySettings.aiming, displaySettings.aimingHeld, displaySettings.commentary, this.isCommentatorHeard()], () => this.repaint());
        // the ways of the balls in the shot a human aims change with it
        watch(() => this.gameState.spinPower.getForwardSpinPower(), () => displaySettings.aiming !== 'off' && this.repaint());
        // the hall is empty while the table is tried
        watch(() => this.gameState.trial ? 0 : crowdLevel(), volume => this.audioPlayer.setCrowdVolume(volume), { immediate: true });
        watch(() => murmurLevel(this.gameState.game !== null && !this.gameState.trial), volume => this.audioPlayer.setMurmurVolume(volume), { immediate: true });

        this.initListeners();
    }

    async startMatch(gameName: string, playerNames: [string, string], raceTo: number, reds: number, table: string, rules = '', clock = false, seats: [Seat, Seat] = [HUMAN, HUMAN], breaks: BreakOrder = 'alternate'): Promise<void> {
        this.matchStartedListeners.forEach(listener => listener());
        this.startingMatch = true;
        this.gameState.players[0].name = playerNames[0];
        this.gameState.players[1].name = playerNames[1];
        this.gameState.seats = [seats[0], seats[1]];
        this.gameState.raceTo = raceTo;
        this.gameState.breaks = breaks;
        // the clock of the variant, before the first frame starts
        this.matchClock = clock ? getPoolVariant(gameName, rules)?.shotClock ?? null : null;
        try {
            await this.resetTable(gameName, hasRedsOption(gameName) ? reds : undefined, hasTableOption(gameName) ? table : undefined, rules);
        } finally {
            this.startingMatch = false;
        }
        this.gameState.reds = reds;
        this.gameState.table = table;
        this.gameState.rules = rules;
        this.gameState.clock = clock;
        this.gameState.game = gameName;
        // the first position is known only now (the game, the reds and the table are set)
        this.tellPosition();
    }

    onPosition(listener: (snapshot: GameSnapshot) => void): void {
        this.positionListeners.push(listener);
    }

    onShotFired(listener: (shot: FiredShot) => void): void {
        this.shotFiredListeners.push(listener);
    }

    onShotResult(listener: (result: ShotResult) => void): void {
        this.shotResultListeners.push(listener);
    }

    onMatchStarted(listener: () => void): void {
        this.matchStartedListeners.push(listener);
    }

    /**
     * The game as it is now, for the record (SNKR-61); null without a game or while the balls roll.
     */
    snapshot(): GameSnapshot | null {
        const state = this.stateManager?.getState();
        if (!this.snookr || !state || this.gameState.game === null || this.gameState.currentGameState.playing) {
            return null;
        }
        const { players, seats } = this.gameState;
        const [score0, score1] = this.stateManager.getScore();
        const [break0, break1] = this.stateManager.getBreakScore();
        const extended = this.gameState.shotClock?.extended ?? [false, false];
        const numbers = this.snookr.getBallSet().map(ball => ball.getBallNumber());
        return {
            version: 1,
            game: this.gameState.game,
            rules: this.gameState.rules,
            table: this.gameState.table,
            reds: this.gameState.reds,
            raceTo: this.gameState.raceTo,
            names: [players[0].name, players[1].name],
            seats: [seats[0], seats[1]],
            frames: [players[0].framesWon ?? 0, players[1].framesWon ?? 0],
            breaker: this.breakingPlayer,
            score: [score0, score1],
            breakScore: [break0, break1],
            state: JSON.parse(JSON.stringify(toRaw(state))) as FrameState,
            inHand: this.gameState.currentGameState.settingCueBall,
            balls: this.ballPlaces().map((place, index) => ({ ...place, number: numbers[index] })),
            extended: [extended[0], extended[1]],
            frameElapsed: this.frameElapsed,
        };
    }

    /**
     * Sets the game up as in the snapshot (SNKR-61: a record, or a position given for a test): the balls, the state
     * of the rules, the score, the frames; in the same game, rules, table and reds only, with the balls at rest. The
     * shots before cannot be undone. Returns the error, null when set up.
     */
    restore(snapshot: GameSnapshot): string | null {
        const game = this.snookr;
        const { currentGameState, rules, table, reds } = this.gameState;
        if (!game || this.gameState.game === null) {
            return 'no game is open';
        }
        if (snapshot.game !== this.gameState.game || snapshot.rules !== rules || snapshot.table !== table || (hasRedsOption(snapshot.game) && snapshot.reds !== reds)) {
            return `open the game ${snapshot.game} (rules ${snapshot.rules || '-'}, table ${snapshot.table}${hasRedsOption(snapshot.game) ? `, reds ${snapshot.reds}` : ''}) first`;
        }
        if (currentGameState.playing) {
            return 'the balls are rolling';
        }
        if (snapshot.balls.length !== game.getBallSet().count()) {
            return `the snapshot has ${snapshot.balls.length} balls, the game ${game.getBallSet().count()}`;
        }
        this.cancelChoice();
        this.dropTrial();
        const order = snapshotOrder(game.getBallSet().map(ball => ball.getBallNumber()), snapshot.balls);
        if (order) {
            game.getBallSet().reorder(order);
        }
        this.placeBalls(snapshot.balls);
        this.stateManager.restore(snapshot.state, snapshot.score, snapshot.breakScore);
        this.breakingPlayer = snapshot.breaker;
        this.gameState.players[0].framesWon = snapshot.frames[0];
        this.gameState.players[1].framesWon = snapshot.frames[1];
        this.gameState.winner = null;
        this.gameState.frameOver = null;
        this.gameState.matchStats = null;
        this.frameElapsed = snapshot.frameElapsed;
        if (this.gameState.shotClock) {
            this.gameState.shotClock.extended = [snapshot.extended[0], snapshot.extended[1]];
        }
        this.plan = null;
        this.startNextShot(snapshot.state, snapshot.inHand);
        this.repaint();
        return null;
    }

    private ballPlaces(): BallPlace[] {
        return this.getGame().getBallSet().map(ball => ({ x: ball.getPosition().getX(), y: ball.getPosition().getY(), potted: ball.isPotted() }));
    }

    /** Puts the balls there, at rest; in the order of the ball set */
    private placeBalls(places: readonly BallPlace[]): void {
        this.getGame().getBallSet().map(ball => ball).forEach((ball, index) => {
            const { x, y, potted } = places[index];
            ball.setPosition(Point.create(x, y)).setPotted(potted);
            ball.setSpeed(Vector.create()).setRollSpeed(Vector.create()).setSideSpin(0);
        });
    }

    /**
     * The players try the table (SNKR-190): the match stands until endTrial. Every shot is only a trial, without the
     * rules, the score, the record and the listeners; Claude and the clocks wait. Only when a shot may be played.
     */
    startTrial(): void {
        const { currentGameState, choice, replay, call, trial } = this.gameState;
        if (!this.snookr || trial || choice || replay || !currentGameState.shooting) {
            return;
        }
        this.beforeTrial = { balls: this.ballPlaces(), currentGameState: { ...currentGameState }, call: call && toRaw(call) };
        this.gameState.call = null;
        this.gameState.calling = false;
        this.gameState.trial = 'free';
        this.repaint();
    }

    /** The balls for a test shot, by their ids; the others are potted. The cue is shown at it next (see showAim) */
    setUpTrial(balls: readonly { id: number; x: number; y: number }[]): void {
        if (!this.beforeTrial || this.gameState.currentGameState.playing) {
            return;
        }
        this.placeBalls(this.ballPlaces().map((place, id) => {
            const given = balls.find(ball => ball.id === id);
            return given ? { x: given.x, y: given.y, potted: false } : { ...place, potted: true };
        }));
        this.gameState.trial = 'shown';
        this.gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        this.repaint();
    }

    /** The match goes on from where it stood */
    endTrial(): void {
        const before = this.beforeTrial;
        if (!before || !this.snookr) {
            return;
        }
        this.dropTrial();
        this.placeBalls(before.balls);
        this.gameState.call = before.call;
        this.gameState.calling = false;
        this.gameState.currentGameState = before.currentGameState;
        this.resetShot();
        this.showAim(null);
    }

    /** The balls of a trial stop at once; where they were before is forgotten */
    private dropTrial(): void {
        if (this.beforeTrial) {
            this.rollingShot = null;
            this.beforeTrial = null;
            this.gameState.trial = null;
        }
    }

    private tellPosition(): void {
        if (!this.positionListeners.length || this.startingMatch) {
            return;
        }
        const snapshot = this.snapshot();
        if (snapshot) {
            this.positionListeners.forEach(listener => listener(snapshot));
        }
    }

    /**
     * Ends the match (back to the welcome screen).
     */
    showWelcome(): void {
        this.stopClocks();
        this.cancelChoice();
        this.dropTrial();
        this.snookr = null;
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        this.gameState.winner = null;
        this.gameState.frameOver = null;
        this.gameState.matchStats = null;
        this.gameState.game = null;
        this.gameState.claudeHeld = false;
    }

    /**
     * Holds Claude back from its next move, or lets it play (SNKR-153); a shot it shows already is not played. Not
     * without Claude in the match, once it is over or while a record is played again.
     */
    holdClaude(held: boolean): void {
        const { game, winner, replay, seats } = this.gameState;
        this.gameState.claudeHeld = held && game !== null && winner === null && !replay && seats.some(isClaudeSeat);
    }

    /**
     * A human plays for the player at the table: the mouse and the keys of the spin play only then (in the turn of
     * Claude it plays through its API). Ctrl+Z works in every turn: it takes back the last shot of either player. Nobody
     * plays while a record is played again. Whoever's turn it is, a human tries the table.
     */
    isHumanAtTable(): boolean {
        if (this.gameState.trial) {
            return this.gameState.trial === 'free';
        }
        return !this.gameState.replay && !isClaudeSeat(this.gameState.seats[this.gameState.currentPlayer]);
    }

    initListeners(): void {
        window.addEventListener('mousedown', (event) => {
            if (!this.isHumanAtTable()) {
                return;
            }
            if (this.snookr && this.gameState.calling && event.target === this.tableRenderer.canvasElement) {
                this.pickCall(this.tableRenderer.getPointer(event));
            } else if (this.snookr && !this.gameState.currentGameState.playing) {
                this.tableController.handleMouseDown(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            this.askRepaint();
        });

        window.addEventListener('mouseup', (event) => {
            if (!this.isHumanAtTable()) {
                return;
            }
            if (this.snookr) {
                this.tableController.handleMouseUp(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            if (!this.gameState.currentGameState.playing) {
                this.askRepaint();
            }
        });

        window.addEventListener('mousemove', (event) => {
            if (!this.isHumanAtTable()) {
                return;
            }
            if (this.snookr) {
                this.tableController.handleMouseMove(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            if (!this.gameState.currentGameState.playing) {
                this.askRepaint();
            }
        });

        window.addEventListener('keydown', ({ which, ctrlKey }) => {
            const spin = !this.gameState.currentGameState.playing && this.isHumanAtTable();
            switch (which) {
                case 37:
                    if (spin) {
                        this.gameState.spinPower.changeSideSpinPower(-1 / 12);
                    }
                    break;
                case 39:
                    if (spin) {
                        this.gameState.spinPower.changeSideSpinPower(1 / 12);
                    }
                    break;
                case 40:
                    if (spin) {
                        this.gameState.spinPower.changeForwardSpinPower(-1 / 12);
                    }
                    break;
                case 38:
                    if (spin) {
                        this.gameState.spinPower.changeForwardSpinPower(1 / 12);
                    }
                    break;
                case 90:
                    if (ctrlKey) {
                        this.askUndo();
                    }
                    break;
            }
        });

        bus.on('snookrEvent.tableViewMounted', ({ gameId, containerElement, canvasElement, backgroundImageElement, cueElement }) => {
            if (gameId === this.getGameId()) {
                // the table view is mounted after the game is loaded (it is shown when the match starts)
                this.tableRenderer.mount(containerElement, canvasElement, backgroundImageElement, cueElement);
                this.repaint();
                // the table is as big as the window lets it, also when nothing moves on it (F11)
                this.tableResize.disconnect();
                this.tableResize.observe(containerElement);
            }
        });
    }

    getGameId(): number {
        return this.gameId;
    }

    getGame(): SnookrGame {
        if (!this.snookr) {
            throw new Error('Game is not loaded');
        }
        return this.snookr;
    }

    getGameState(): GameState {
        return this.gameState;
    }

    /**
     * The game on the table, null before the first match.
     */
    findGame(): SnookrGame | null {
        return this.snookr;
    }

    /**
     * The state of the frame as the rules see it, null before the first match.
     */
    getFrameState(): FrameState | null {
        return this.snookr ? this.stateManager.getState() : null;
    }

    /**
     * Puts the cue ball in hand there (the API of the players outside of the page); false when the place is not
     * allowed.
     */
    placeCueBall(position: Point): boolean {
        const placed = this.getGame().setCueBallPosition(position);
        this.repaint();
        return placed;
    }

    /**
     * Declares the next shot (the API of the players outside of the page); the call is checked by the caller.
     */
    setCall(call: ShotCall<SnookrBall> | null): void {
        this.gameState.call = call;
        this.gameState.calling = false;
        this.repaint();
    }

    /**
     * Shows the cue aimed at the point of the table without the mouse; null: no aim shown.
     *
     * @param pull how far the tip is drawn back from the cue ball (ball radii)
     * @param ghost where the ghost ball is drawn, null: nowhere (SNKR-159)
     * @param thought where the balls would go, when the player only thinks about the shot (SNKR-164)
     */
    showAim(target: Point | null, pull = 0, ghost: Point | null = null, thought?: ThoughtOnTable): void {
        if (!this.snookr) {
            return;
        }
        this.thought = thought ?? null;
        this.tableController.aimAt(target && this.tableRenderer.getScreenPosition(target), this.tableRenderer, this.snookr.getCueBall(), pull, ghost && this.tableRenderer.getScreenPosition(ghost));
        if (thought) {
            this.askRepaint();
        } else {
            this.repaint();
        }
    }

    /** What is shown of the shot a human aims, null: nothing more than the ghost ball under the mouse */
    private showMouseAim(): AimShown | null {
        const { aiming, aimingHeld } = displaySettings;
        const { currentGameState, spinPower } = this.gameState;
        const aim = aiming !== 'off' && !currentGameState.playing && this.isHumanAtTable() ? this.tableController.getMouseAim(currentGameState) : null;
        if (aiming === 'off' || !aim || (aimingHeld && !aim.held) || !this.tableRenderer.isMounted()) {
            this.aimPreview.clear();
            return null;
        }
        const at = this.tableRenderer.getTablePosition(aim.at);
        return this.aimPreview.show(this.getGame(), { x: at.getX(), y: at.getY() }, { forward: spinPower.getForwardSpinPower(), side: spinPower.getSideSpinPower() }, aiming, performance.now());
    }

    /** Repaints in the next frame, once however many times it is asked */
    private askRepaint(): void {
        if (this.repaintAsked) {
            return;
        }
        this.repaintAsked = true;
        window.requestAnimationFrame(() => {
            this.repaintAsked = false;
            this.repaint();
        });
    }

    /**
     * Shows the cue ball in hand carried by the player without the mouse (SNKR-162); it stays where it is. null: it is seen
     * where it is.
     */
    showCueBall(held: HeldCueBall | null): void {
        this.heldCueBall = held;
        this.repaint();
    }

    /**
     * The plan of the player at the table drawn on it (not while the balls roll); null: none.
     */
    showPlan(plan: PlanOnTable | null): void {
        this.plan = plan;
        this.repaint();
    }

    /** What the commentator draws at its words (SNKR-158), by the clock of performance.now(); not while the balls roll */
    showPen(marks: readonly PenMark[]): void {
        this.pen = marks;
        this.askRepaint();
    }

    /** A session of Claude commentates and its voice is on */
    private isCommentatorHeard(): boolean {
        return !!this.gameState.claudeConnection?.commentator && !this.gameState.muted && commentatorLevel() > 0;
    }

    onShotCompleted(listener: (shot: Shot, outcome: ShotOutcome<FrameState>, player: number) => void): void {
        this.shotCompletedListeners.push(listener);
    }

    onFrameCompleted(listener: (winner: number) => void): void {
        this.frameCompletedListeners.push(listener);
    }

    resetShot(): void {
        this.gameState.spinPower.clear();
    }

    /**
     * A new frame.
     *
     * @param breaker who breaks it (the other player than in the frame before when omitted)
     */
    resetGame(breaker: number = 1 - this.breakingPlayer): void {
        this.getGame().resetGame();
        this.breakingPlayer = breaker;
        this.stateManager.reset();
        this.resetClocks();
        this.startNextShot(this.getRuleset().startFrame(this.breakingPlayer, this.getGame().getBallSet().map(ball => ball)), true);
    }

    private getRuleset(): Ruleset<FrameState, SnookrBall> {
        return this.getGame().getRuleset();
    }

    private getRulesContext(): RulesContext<SnookrBall> {
        const [score0, score1] = this.stateManager.getScore();
        return {
            balls: this.getGame().getBallSet().map(ball => ball),
            cueBall: this.getGame().getCueBall(),
            scores: [score0, score1],
            random: Math.random,
        };
    }

    /**
     * What the texts of the rules need: the names of the players, the look of the pool balls.
     */
    private getTextContext(): RulesTextContext {
        return {
            names: [this.gameState.players[0].name, this.gameState.players[1].name],
            skin: getPoolVariant(this.gameState.game ?? '', this.gameState.rules)?.skin ?? 'numbered',
        };
    }

    resetMatch(): void {
        this.dropTrial();
        this.gameState.claudeHeld = false;
        this.gameState.winner = null;
        this.gameState.frameOver = null;
        this.gameState.matchStats = null;
        this.matchStats = new MatchStats();
        this.gameState.players[0].framesWon = 0;
        this.gameState.players[1].framesWon = 0;

        this.resetGame(Math.floor(Math.random() * 2));
    }

    /** How the table looks (SNKR-30): only the picture, the game and the record are the same */
    setTableAppearance(appearance: TableAppearance): void {
        this.tableRenderer.setAppearance(appearance);
    }

    async resetTable(gameName: string, reds?: number, table?: string, rules = ''): Promise<void> {
        const variant = getPoolVariant(gameName, rules);
        const game = variant
            ? await this.gameLoader.loadPool({ table: table !== undefined && isPoolTableSize(table) ? table : variant.defaultTable, variant })
            : await this.gameLoader.load(gameName, reds, table);
        this.cancelChoice();
        this.snookr = game;
        this.stateManager = new SnookrGameStateManager(game.getBallSet());
        this.resetMatch();

        this.tableRenderer.setTable(game.getTable());
        this.tableRenderer.setResourceLoader(game.getResourceLoader());
        this.tableRenderer.setBallLook(game.getBallLook());
        this.tableController.setPositionValidator(game.validateCueBallPosition.bind(game));
        this.repaint();
    }

    updateGameState(currentGameState: CurrentGameState): void {
        this.updateScores();
        this.gameState.currentPlayer = this.stateManager.getPlayer();
        this.gameState.currentGameState = currentGameState;
        this.updateNotes();
    }

    private updateScores(): void {
        this.gameState.players[0].score = this.stateManager.getScore()[0];
        this.gameState.players[1].score = this.stateManager.getScore()[1];

        this.gameState.players[0].breakValue = this.stateManager.getBreakScore()[0];
        this.gameState.players[1].breakValue = this.stateManager.getBreakScore()[1];
    }

    /**
     * Notes of the rules about the position (e.g. snookered, touching ball, frame ball, snookers required).
     */
    private updateNotes(): void {
        const state = this.stateManager.getState();
        const { playing, settingCueBall } = this.gameState.currentGameState;
        this.gameState.notes = state
            ? this.getRuleset().getNotes(state, this.getRulesContext(), playing ? 'rolling' : settingCueBall ? 'inHand' : 'aiming')
            : [[], []];
    }

    repaint(): void {
        if (this.snookr) {
            // the ghost ball of a less exact hand is blurred (SNKR-85)
            const blur = ghostBlur(seatAccuracy(this.gameState.seats[this.gameState.currentPlayer]));
            const { settingCueBall, playing } = this.gameState.currentGameState;
            const held = settingCueBall && !playing ? this.heldCueBall : null;
            // the arrows on the cue ball in hand are for the mouse of a human
            const byMouse = settingCueBall && !isClaudeSeat(this.gameState.seats[this.gameState.currentPlayer]);
            const aimed = this.showMouseAim();
            this.tableController.repaint(this.tableRenderer, this.snookr.getBallSet(), this.snookr.getCueBall(), { ...this.gameState.currentGameState, settingCueBall: byMouse }, blur, this.gameState.spinPower.getSideSpinPower(), held, aimed?.ghost && this.tableRenderer.getScreenPosition(aimed.ghost));
            const { call, calling } = this.gameState;
            if (call?.ball || call?.pocket !== undefined || call?.rails?.length || calling) {
                this.tableRenderer.paintCall(this.getCallMarks());
            }
            const now = performance.now();
            const pen = playing ? [] : penLeft(this.pen, now);
            const hidden = thinkingHidden(displaySettings.commentary, this.isCommentatorHeard(), pen.length > 0);
            if (this.plan && displaySettings.plan && !hidden && !playing) {
                this.tableRenderer.paintPlan(this.plan);
            }
            const thought = aimed?.thought ?? (hidden ? null : this.thought);
            if (thought && !playing) {
                this.tableRenderer.paintThought(thought, now);
                // its balls go smoothly, the cue of Claude is moved less often
                if (!aimed || aimed.moving) {
                    this.askRepaint();
                }
            }
            if (pen.length) {
                this.tableRenderer.paintPen(pen, now);
                // once more after the last of it is gone: the plan and the thinking come back
                if (penMoves(pen, now)) {
                    this.askRepaint();
                }
            }
        }
    }

    /**
     * Nothing declared for the shot yet; what the rules let the player declare.
     */
    private resetDeclarations(state: FrameState): void {
        this.thought = null;
        this.pen = [];
        this.heldCueBall = null;
        this.gameState.call = null;
        this.gameState.calling = false;
        this.gameState.pushOutAllowed = this.getRuleset().canPushOut?.(state) ?? false;
        this.gameState.callOptions = this.getRuleset().callOptions?.(state) ?? null;
    }

    /**
     * Calling: a click on an object ball calls it, a click on a pocket calls the pocket, a click on a rail (bank pool)
     * adds it to the called rails (on the last one again: takes it back); with everything called the clicks aim again.
     * When the rules ask for a pocket alone (the one-pocket breaker), a click on one of the pockets chooses it.
     */
    private pickCall(screenPosition: Point): void {
        const options = this.gameState.callOptions;
        if (!options) {
            return;
        }
        const game = this.getGame();
        const position = this.tableRenderer.getTablePosition(screenPosition);
        const pots = game.getTable().getTablePots().getPots();
        const pocket = pots.findIndex(pot => pot.getCenter().getDistance(position) <= pot.getRadius() * 1.5);
        if (options.pocketChoice) {
            // one-pocket: the pocket alone
            if (options.pocketChoice.includes(pocket)) {
                this.gameState.call = { pocket };
                this.gameState.calling = false;
            }
            return;
        }
        const state = this.stateManager.getStateOrFail();
        // pool: any ball may be called (e.g. a combination); snooker: the nominated ball becomes the ball on
        const callable = (each: SnookrBall): boolean => options.pocket || this.getRuleset().isBallOn(state, each);
        const ball = game.getBallSet().unpotted().not(game.getCueBall())
            .filter(each => callable(each) && each.getPosition().getDistance(position) <= each.getBallRadius() * 1.2).first();
        const layout = game.getTable().getPoolLayout();
        const rail = options.rails && layout ? railAt(layout, position, game.getCueBall().getBallRadius() * 3) : null;
        // a ball called instead of a safety or a push out
        const call: ShotCall<SnookrBall> = this.gameState.call?.safety || this.gameState.call?.pushOut ? {} : { ...this.gameState.call };
        if (ball) {
            call.ball = markRaw(ball);
            // the rails of another ball are called again
            call.rails = options.rails ? [] : undefined;
        } else if (options.pocket && pocket >= 0) {
            call.pocket = pocket;
        } else if (rail !== null && call.ball) {
            const rails = call.rails ?? [];
            call.rails = rails[rails.length - 1] === rail ? rails.slice(0, -1) : [...rails, rail];
        } else {
            return;
        }
        this.gameState.call = call;
        if (call.ball && (!options.pocket || call.pocket !== undefined) && (!options.rails || call.rails?.length)) {
            this.gameState.calling = false;
        }
    }

    /**
     * What is called, and while calling: the pockets and the rails (bank pool) to pick from.
     */
    private getCallMarks(): CallMarks {
        const table = this.getGame().getTable();
        const layout = table.getPoolLayout();
        const lines = layout ? railLines(layout) : {};
        const { call, calling, callOptions } = this.gameState;
        const allPockets = table.getTablePots().getPots().map((_, index) => index);
        const pocketHints = callOptions?.pocketChoice ?? (callOptions?.pocket ? allPockets : []);
        return {
            ball: call?.ball ? toRaw(call.ball) : null,
            pocket: call?.pocket ?? null,
            pocketHints: calling ? pocketHints : [],
            rails: (call?.rails ?? []).map(rail => lines[rail]).filter(line => !!line),
            railHints: calling && callOptions?.rails ? Object.values(lines) : [],
        };
    }

    private startNextShot(nextState: FrameState, settingCueBall: boolean): void {
        if (settingCueBall) {
            this.getGame().setCueBallZone(this.getRuleset().cueBallZone(nextState));
        }
        this.stateManager.setState(nextState);
        this.resetDeclarations(nextState);
        this.updateGameState({
            playing: false,
            shooting: true,
            settingCueBall
        });
        this.resetShot();
        this.startShotClock(nextState);
        this.tellPosition();
    }

    /** The id of the ball: its index in the ball set (as in the API of the players) */
    private ballId(ball: SnookrBall): number {
        return this.getGame().getBallSet().map(each => each).indexOf(ball);
    }

    /**
     * A new frame: the frame clock of the rules (it starts with the opening stroke), nobody has taken the extension
     * of the shot clock yet.
     */
    private resetClocks(): void {
        this.stopClocks();
        this.frameElapsed = 0;
        this.frameClockRunning = false;
        this.gameState.frameClock = this.getRuleset().frameSeconds ?? null;
        this.gameState.shotClock = null;
    }

    /**
     * The shot clock starts when the balls come to rest (WEPF 6j, Snooker Shootout R4): the clock of the rules, or
     * the one the players chose for the match.
     */
    private startShotClock(state: FrameState): void {
        const clock = this.getRuleset().shotClock?.(state, this.frameElapsed) ?? this.matchClock;
        const extended = this.gameState.shotClock?.extended ?? [false, false];
        this.gameState.shotClock = clock ? { remaining: clock.seconds, extension: clock.extension, extended } : null;
        if (this.clockTimer === null && (clock || this.gameState.frameClock !== null)) {
            let last = performance.now();
            this.clockTimer = window.setInterval(() => {
                const now = performance.now();
                this.tickClocks((now - last) / 1000);
                last = now;
            }, 100);
        }
    }

    /**
     * The clocks stop while a question is open; the shot clock runs only while the player may shoot, the frame clock
     * also while the balls roll. When the frame time is up the stroke being played is completed (Snooker Shootout
     * R11) and the frame ends once the balls are at rest. They wait while Claude to play is not connected (SNKR-102) or
     * held back (SNKR-153) and while a record is played again.
     */
    private tickClocks(elapsed: number): void {
        const { shotClock, frameClock, currentGameState, choice, replay, trial } = this.gameState;
        if (choice || replay || trial || !this.snookr || claudeAway(this.gameState, this.gameState.currentPlayer) || claudeWaits(this.gameState)) {
            return;
        }
        if (frameClock !== null && this.frameClockRunning) {
            this.frameElapsed += elapsed;
            this.gameState.frameClock = Math.max(0, frameClock - elapsed);
            if (this.gameState.frameClock === 0 && currentGameState.shooting) {
                this.frameTimeUp();
                return;
            }
        }
        if (shotClock && currentGameState.shooting) {
            shotClock.remaining = Math.max(0, shotClock.remaining - elapsed);
            if (shotClock.remaining === 0) {
                this.timeRanOut();
            }
        }
    }

    private stopClocks(): void {
        if (this.clockTimer !== null) {
            window.clearInterval(this.clockTimer);
            this.clockTimer = null;
        }
    }

    /**
     * The frame time is up (Snooker Shootout R1): the rules decide the frame, or a decider follows without the frame
     * clock (R14).
     */
    private frameTimeUp(): void {
        const ruleset = this.getRuleset();
        this.gameState.frameClock = null;
        this.frameClockRunning = false;
        if (!ruleset.timeUp) {
            return;
        }
        this.resetDeclarations(this.stateManager.getStateOrFail());
        this.gameState.callOptions = null;
        this.gameState.pushOutAllowed = false;
        const outcome = ruleset.timeUp(this.stateManager.getStateOrFail(), this.getRulesContext());
        this.getGame().unpotBalls(outcome.ballsToRespot);
        this.stateManager.setResult(outcome.points);
        if (outcome.winner !== null) {
            this.announceWinner(outcome);
        } else {
            this.continuePlay(outcome);
        }
    }

    /**
     * The player at the table adds the extension to the time left, once per frame (WEPF 6j).
     */
    extendShotClock(): void {
        const clock = this.gameState.shotClock;
        const player = this.gameState.currentPlayer;
        if (!clock || clock.extended[player] || !this.gameState.currentGameState.shooting || this.gameState.choice) {
            return;
        }
        clock.remaining += clock.extension;
        clock.extended[player] = true;
    }

    /**
     * No shot within the time: a standard foul (WEPF 6j); it can be taken back like a shot.
     */
    private timeRanOut(): void {
        const ruleset = this.getRuleset();
        if (!ruleset.timeFoul) {
            return;
        }
        this.stateManager.pushState();
        this.gameState.call = null;
        this.gameState.calling = false;
        this.gameState.callOptions = null;
        this.gameState.pushOutAllowed = false;
        this.audioPlayer.playDisappointment();
        const outcome = ruleset.timeFoul(this.stateManager.getStateOrFail(), this.getRulesContext());
        this.stateManager.setResult(outcome.points);
        this.continuePlay(outcome);
    }

    /**
     * One frame of the screen: the physics steps due by the real time (the same pace on every monitor), then the
     * table is painted.
     */
    nextTimeFrame(shotData: ShotRecorder<SnookrBall>): void {
        // the frame of a shot before, come late (a hidden tab): it must not play and judge the one rolling now (SNKR-150)
        if (this.rollingShot !== shotData) {
            return;
        }
        if (!this.gameState.currentGameState.playing) {
            this.repaint();
            return;
        }

        const steps = this.physicsClock.stepsDue(performance.now());
        for (let step = 0; step < steps && this.gameState.currentGameState.playing; step++) {
            this.physicsStep(shotData);
        }

        this.repaint();
        if (this.gameState.currentGameState.playing) {
            window.requestAnimationFrame(() => this.nextTimeFrame(shotData));
        }
    }

    private physicsStep(shotData: ShotRecorder<SnookrBall>): void {
        const state = this.stateManager.getStateOrFail();
        const judge = (): ShotJudgment => this.getRuleset().judge(state, shotData);
        const timeFrameData = this.getGame().getPhysics().recalculatePositions(this.getGame().getBallSet(), 1);
        this.tableRenderer.advanceFrame(this.getGame().getBallSet());
        const alreadyTouched = !!shotData.getFirstTouched();
        shotData.update(timeFrameData, this.getGame().getBallSet().unpotted());

        if (timeFrameData.getBallHitsBallPower()) {
            // as loud as before the real speeds
            this.audioPlayer.playBallHitsBall(timeFrameData.getBallHitsBallPower() / SHOT_POWER_TO_SPEED);
        }

        if (timeFrameData.getBallsPotted().count()) {
            this.audioPlayer.playBallHitsPocket();
        }
        // the crowd at once, as the balls still roll: at every pot and at the first ball hit (SNKR-105)
        if (timeFrameData.getBallsPotted().count() || (!alreadyTouched && timeFrameData.getFirstTouched())) {
            const reaction = this.crowd.react(judge());
            this.playCrowd(reaction, reaction === 'applause' && isTrickPot(shotData, this.getPocketCentres(), railsOf(this.getGame())));
        }
        const played = shotData.getFirstTouched();
        // legal in pool only once a ball got to a cushion (WPA 3.3); a wrong ball has made the crowd groan already
        if (played && this.snookered && (!this.getGame().getTable().getPoolLayout() || shotData.getLog().isRailAfterContact())) {
            this.applaudEscape(shotData);
        }
        if (played && this.nearMiss) {
            const cushions = timeFrameData.getEvents().flatMap(event => event.type === 'cushion' && toRaw(event.ball) === toRaw(played) ? [{ x: event.position.getX(), y: event.position.getY() }] : []);
            if (this.nearMiss.step(played, cushions)) {
                this.playCrowd(this.crowd.moment('nearMiss'));
            }
        }

        if (this.getGame().getBallSet().allStopped()) {
            this.shotCompleted(shotData);
        }
    }

    setCueBallPosition({ position }: { position: Point }): void {
        this.getGame().setCueBallPosition(position);
    }

    private playCrowd(reaction: 'applause' | 'groan' | null, loud = false): void {
        if (reaction === 'applause') {
            this.audioPlayer.playApplause(loud);
        } else if (reaction === 'groan') {
            this.audioPlayer.playDisappointment();
        }
    }

    /** The ball on hit off a cushion out of a snooker (SNKR-120) */
    private applaudEscape(shotData: Shot<SnookrBall>): void {
        this.snookered = false;
        if (isOffCushion(shotData)) {
            this.playCrowd(this.crowd.moment('snookerEscape'));
        }
    }

    /** No ball on can be hit full in a straight line */
    private isPlayerSnookered(state: FrameState): boolean {
        const cueBall = this.getGame().getCueBall();
        const balls = this.getGame().getBallSet().unpotted().map(ball => ball);
        const ballsOn = balls.filter(ball => ball !== cueBall && this.getRuleset().isBallOn(state, ball));
        return ballsOn.length > 0 && isSnookered(new BallSet(balls), new BallSet(ballsOn));
    }

    private getPocketCentres(): { x: number; y: number }[] {
        return this.getGame().getTable().getTablePots().getPots().map(pot => ({ x: pot.getCenter().getX(), y: pot.getCenter().getY() }));
    }

    /** The mouths of the pockets of the table */
    private getMouths(): PocketMouth[] {
        const pockets = this.getPocketCentres();
        const arcs = this.getGame().getTableBoundary().getBoundaryElements().flatMap(element => element instanceof LineArc
            ? [{ center: { x: element.getCenter().getX(), y: element.getCenter().getY() }, radius: element.getRadius() }]
            : []);
        return pocketMouths(pockets, arcs).filter(mouth => mouth !== null);
    }

    /** The shot left the other player snookered, or without a pot after a called safety (SNKR-120) */
    private isGoodSafety(shotData: Shot<SnookrBall>, outcome: ShotOutcome<FrameState, SnookrBall>, player: number): boolean {
        const next = outcome.choices[0];
        if (outcome.choices.length !== 1 || outcome.message || outcome.winner !== null || next.state.player === player || next.cueBallInHand || shotData.getBallsPotted().length) {
            return false;
        }
        const cueBall = this.getGame().getCueBall();
        const balls = this.getGame().getBallSet().unpotted().map(ball => ball);
        const ballsOn = balls.filter(ball => ball !== cueBall && this.getRuleset().isBallOn(next.state, ball));
        return isGoodSafety({ cueBall, balls, ballsOn, mouths: this.getMouths(), called: !!shotData.getCall()?.safety });
    }

    shotFired({ speed: aimed, deviation }: MouseShot): void {
        const { trial } = this.gameState;
        if (trial) {
            this.gameState.trial = 'free';
        }
        this.crowd.reset();
        const frameState = this.stateManager.getStateOrFail();
        // not on the break, nor when no pot is played
        const { call } = this.gameState;
        this.nearMiss = ('isBreak' in frameState && frameState.isBreak) || call?.safety || call?.pushOut ? null : new NearMiss(this.getMouths());
        this.snookered = !call?.pushOut && this.isPlayerSnookered(frameState);
        if (!trial) {
            // the frame clock starts with the opening stroke (Snooker Shootout R1)
            this.frameClockRunning = this.gameState.frameClock !== null;
            this.stateManager.pushState();
        }

        // a crooked stroke of a human hits the cue ball off the point aimed at (SNKR-36): the spin and the power as hit
        let speed = aimed;
        const accuracy = deviation === undefined ? undefined : seatAccuracy(this.gameState.seats[this.stateManager.getPlayer()]);
        if (accuracy) {
            const spinPower = this.gameState.spinPower;
            const miss = strokeMiss(deviation!, spinPower.getForwardSpinPower(), spinPower.getSideSpinPower(), accuracy, aimed.getLength() / this.getGame().getPhysics().getSetting('maxShotPower'));
            spinPower.setPower(miss.forward, miss.side);
            speed = aimed.clone().scale(miss.powerFactor);
        }

        const physics = this.getGame().getPhysics();
        const launch = cueLaunch(physics, speed, this.gameState.spinPower.getForwardSpinPower(), this.gameState.spinPower.getSideSpinPower());

        this.audioPlayer.playCueHitsBall(launch.shotPower / physics.getSetting('maxShotPower'));

        const cueBall = this.getGame().getCueBall();
        if (this.shotFiredListeners.length && !trial) {
            const call = this.gameState.call && toRaw(this.gameState.call);
            const fired: FiredShot = {
                player: this.stateManager.getPlayer(),
                cueBall: { x: cueBall.getPosition().getX(), y: cueBall.getPosition().getY() },
                speed: { x: speed.getX(), y: speed.getY() },
                forward: this.gameState.spinPower.getForwardSpinPower(),
                side: this.gameState.spinPower.getSideSpinPower(),
                call: call ? { ...call, ball: call.ball ? this.ballId(toRaw(call.ball)) : undefined } : null,
            };
            this.shotFiredListeners.forEach(listener => listener(fired));
        }
        const touchingBalls = getTouchingBalls(cueBall, this.getGame().getBallSet());
        const shotData = new ShotRecorder<SnookrBall>(touchingBalls, getPushedBall(cueBall, touchingBalls, launch.shot));
        // the raw call: the rules compare the called ball with the balls of the game
        shotData.setCall(this.gameState.call && toRaw(this.gameState.call));
        if (!trial) {
            this.gameState.pushOutAllowed = false;
            this.gameState.callOptions = null;
        }
        this.gameState.calling = false;
        shotData.getLog().track(this.getGame().getBallSet().unpotted());
        this.tableRenderer.startShot(this.getGame().getBallSet());
        cueBall.setSpeed(launch.speed);
        cueBall.setRollSpeed(launch.rollSpeed);
        cueBall.setSideSpin(launch.sideSpin);
        this.gameState.currentGameState.playing = true;
        this.gameState.currentGameState.shooting = false;
        this.gameState.currentGameState.settingCueBall = false;
        if (!trial) {
            this.updateNotes();
        }
        this.physicsClock.start(performance.now());
        this.rollingShot = shotData;
        this.nextTimeFrame(shotData);
    }

    /** The balls of a trial stay where they stopped; without the cue ball there is nothing to try: all as before */
    private trialCompleted({ balls }: { balls: BallPlace[] }): void {
        if (this.getGame().getCueBall().isPotted()) {
            this.placeBalls(balls);
        }
        this.gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        this.resetShot();
        this.repaint();
    }

    shotCompleted(shotData: Shot<SnookrBall>): void {
        if (this.beforeTrial) {
            this.trialCompleted(this.beforeTrial);
            return;
        }
        const player = this.stateManager.getPlayer();
        const state = this.stateManager.getStateOrFail();
        const outcome = this.getRuleset().evaluate(state, shotData, this.getRulesContext());
        // no ball hit; playing away from a touching ball on counts as hitting it (snooker), a push out needs none (WPA 5.4)
        if (!shotData.getFirstTouched() && !shotData.getCall()?.pushOut && !shotData.getTouchingBalls().some(ball => this.getRuleset().isBallOn(state, ball))) {
            this.playCrowd(this.crowd.react('foul'));
        }
        // the rules without a cushion after the contact
        if (this.snookered && shotData.getFirstTouched() && !isFoulMessage(outcome.message)) {
            this.applaudEscape(shotData);
        }
        if (this.isGoodSafety(shotData, outcome, player)) {
            this.playCrowd(this.crowd.moment('goodSafety'));
        }

        this.getGame().unpotBalls(outcome.ballsToRespot);
        this.stateManager.setResult(outcome.points);
        const cueBall = this.getGame().getCueBall();
        this.matchStats.shot({
            player,
            potted: shotData.getBallsPotted().filter(ball => toRaw(ball) !== toRaw(cueBall)).length,
            foul: isFoulMessage(outcome.message),
            points: outcome.points,
        });
        this.shotCompletedListeners.forEach(listener => listener(shotData, outcome, player));
        if (this.shotResultListeners.length) {
            const first = shotData.getFirstTouched();
            const result: ShotResult = {
                potted: shotData.getBallsPotted().map(ball => this.ballId(ball)),
                firstTouched: first ? this.ballId(first) : null,
                points: [outcome.points[0], outcome.points[1]],
                message: outcome.message?.kind ?? null,
                winner: outcome.winner,
            };
            this.shotResultListeners.forEach(listener => listener(result));
        }

        if (outcome.winner !== null) {
            this.announceWinner(outcome);
        } else {
            this.continuePlay(outcome);
        }
    }

    /**
     * The next shot: at once, or after the players answer the question of the rules (e.g. who plays after a foul).
     * A question with one choice is a message: its state is shown while it is open.
     */
    private continuePlay({ choices, message }: ShotOutcome<FrameState, SnookrBall>): void {
        const play = (choice: ShotChoice<FrameState, SnookrBall>): void => {
            if (choice.restoreBalls) {
                this.stateManager.restoreBallsBeforeShot();
            }
            if (choice.rerack) {
                this.getGame().resetGame();
            }
            if (choice.respotOnly) {
                this.getGame().getBallSet().forEach(ball => ball.setPotted());
                this.getGame().unpotBalls(choice.respotOnly);
            }
            let cueBallInHand = choice.cueBallInHand;
            if (choice.rerackPotted) {
                // 14.1: the cue ball in the way of the new rack may be in hand above the head string (WPA 7.8)
                cueBallInHand = this.getGame().rerackPotted() || cueBallInHand;
            }
            this.startNextShot(choice.state, cueBallInHand);
            this.repaint();
        };

        // nothing to choose and Claude plays next: no message to wait for (SNKR-96); Claude is told by its API
        if (!message || (choices.length === 1 && isClaudeSeat(this.gameState.seats[choices[0].state.player]))) {
            play(choices[0]);
            return;
        }

        // nothing can be played until the players answer
        const blocked = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        if (choices.length === 1) {
            this.stateManager.setState(choices[0].state);
            this.updateGameState(blocked);
        } else {
            this.gameState.currentGameState = blocked;
        }
        this.repaint();
        const context = this.getTextContext();
        void this.ask({
            ...describeMessage(message, choices, context),
            options: describeChoices(choices, context),
            decider: choices.length > 1 ? messageDecider(message) : null,
        }).then(index => play(choices[index]));
    }

    /**
     * Ctrl+Z: asks in the dialog whether to take the last shot back. Not while the balls are rolling; a question
     * already open (e.g. after a foul) comes back when the players do not undo.
     */
    private askUndo(): void {
        if (!this.snookr || !this.stateManager.canPopState() || this.gameState.currentGameState.playing || this.askingUndo || this.gameState.replay || this.gameState.trial) {
            return;
        }
        const openChoice = this.gameState.choice;
        const openChoiceResolver = this.choiceResolver;
        const shotState = this.gameState.currentGameState;
        // nothing can be played until the players answer
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        this.askingUndo = true;
        const { ui } = texts();
        void this.ask({
            title: ui.undoTitle,
            description: ui.undoDescription,
            options: [ui.undo, ui.playOn],
        }).then(index => {
            this.askingUndo = false;
            if (index === 0) {
                this.undo();
            } else if (openChoice) {
                this.choiceResolver = openChoiceResolver;
                this.gameState.choice = openChoice;
            } else {
                this.gameState.currentGameState = shotState;
                this.repaint();
            }
        });
    }

    private undo(): void {
        this.cancelChoice();
        this.stateManager.popState();
        this.resetDeclarations(this.stateManager.getStateOrFail());
        this.resetShot();
        this.updateGameState({
            shooting: true,
            playing: false,
            settingCueBall: false
        });
        this.startShotClock(this.stateManager.getStateOrFail());
        this.repaint();
        this.tellPosition();
    }

    /**
     * Asks whether to end the match and go back to the menu; resolves with true when the players agree (at once when
     * the match is over).
     */
    confirmLeave(): Promise<boolean> {
        if (this.gameState.winner !== null) {
            return Promise.resolve(true);
        }
        if (this.gameState.choice) {
            // another question is open: the menu button waits for it
            return Promise.resolve(false);
        }
        const shotState = this.gameState.currentGameState;
        if (!shotState.playing) {
            // nothing can be played until the players answer (rolling balls are left to stop)
            this.gameState.currentGameState = {
                playing: false,
                shooting: false,
                settingCueBall: false
            };
        }
        const { ui } = texts();
        return this.ask({
            title: ui.leaveTitle,
            description: ui.leaveDescription,
            options: [ui.backToMenu, ui.playOn],
        }).then(index => {
            if (index !== 0 && !shotState.playing) {
                this.gameState.currentGameState = shotState;
                this.repaint();
            }
            return index === 0;
        });
    }

    /**
     * The player at the table concedes the frame (after confirming in the dialog).
     */
    concede(): void {
        const state = this.stateManager.getState();
        if (!this.snookr || !state || !this.gameState.currentGameState.shooting || this.gameState.choice || this.gameState.trial || !this.isHumanAtTable()) {
            return;
        }
        const player = state.player;
        const [name, opponentName] = [this.gameState.players[player].name, this.gameState.players[1 - player].name];
        const shotState = this.gameState.currentGameState;
        // nothing can be played until the players answer
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        const { ui } = texts();
        void this.ask({
            title: ui.concedeTitle(name),
            description: ui.concedeDescription(opponentName),
            options: [ui.concedeFrame, ui.playOn],
        }).then(index => {
            if (index === 0) {
                this.gameCompleted(1 - player);
            } else {
                this.gameState.currentGameState = shotState;
                this.repaint();
            }
        });
    }

    /**
     * The frame is decided; the message of the rules, when there is one, is told on the screen of its end.
     */
    private announceWinner({ winner, message, choices }: ShotOutcome<FrameState>): void {
        if (winner === null) {
            return;
        }
        const said = message && describeMessage(message, choices, this.getTextContext());
        this.gameCompleted(winner, said ? [said.title, said.description].filter(Boolean).join('\n') : null);
    }

    /**
     * The frame is over: the result of the match when it is won, else the end of the frame waits for the players
     * (SNKR-90): the next frame starts on continueMatch.
     *
     * @param winner the player who gets the frame (by the rules or because the opponent conceded)
     * @param reason what the rules said about the end of the frame
     */
    gameCompleted(winner: number, reason: string | null = null): void {
        const [player0, player1] = this.gameState.players;
        player0.framesWon = (player0.framesWon ?? 0) + Number(winner === 0);
        player1.framesWon = (player1.framesWon ?? 0) + Number(winner === 1);
        const stats = this.matchStats.frameOver(winner);
        this.frameCompletedListeners.forEach(listener => listener(winner));

        this.stopClocks();
        // nothing is played until the next frame
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        if (Math.max(player0.framesWon, player1.framesWon) >= this.gameState.raceTo) {
            // the match result is shown over the table until the player goes back to the menu
            const match = this.matchStats.getMatch();
            this.gameState.matchStats = {
                players: match,
                frames: [...this.matchStats.getFrames()],
                duration: this.matchStats.getDuration(),
                byPoints: scoresPoints(match),
                reason,
            };
            this.gameState.winner = player0.framesWon > player1.framesWon ? 0 : 1;
            return;
        }
        const frameOver: FrameOver = { stats, reason, nextBreaker: nextBreaker(this.gameState.breaks, this.breakingPlayer, winner), byPoints: scoresPoints(this.matchStats.getMatch()) };
        this.gameState.frameOver = frameOver;
        // Claude against Claude: nobody at the page has to go on
        if (this.gameState.seats.every(isClaudeSeat)) {
            window.setTimeout(() => toRaw(this.gameState.frameOver) === frameOver && this.continueMatch(), CLAUDE_FRAME_OVER_TIME);
        }
    }

    /** The players go on from the end of the frame (SNKR-90): the next frame */
    continueMatch(): void {
        const frameOver = this.gameState.frameOver;
        if (!frameOver) {
            return;
        }
        this.gameState.frameOver = null;
        this.resetGame(frameOver.nextBreaker);
    }

    /**
     * Shows the question in a dialog, resolves with the index of the chosen option; the promise is never settled if
     * the question is cancelled (undo, back to the menu, another game).
     */
    private ask(choice: SnookrChoice): Promise<number> {
        return new Promise(resolve => {
            this.choiceResolver = resolve;
            this.gameState.choice = choice;
            // Claude against Claude: a message with one option closes by itself (nobody at the page has to)
            if (choice.options.length === 1 && this.gameState.seats.every(isClaudeSeat)) {
                window.setTimeout(() => this.choiceResolver === resolve && this.choose(0), CLAUDE_MESSAGE_TIME);
            }
        });
    }

    /**
     * Answer to the dialog: index of the chosen option.
     */
    choose(index: number): void {
        const resolve = this.choiceResolver;
        this.choiceResolver = null;
        this.gameState.choice = null;
        resolve?.(index);
    }

    private cancelChoice(): void {
        this.askingUndo = false;
        this.choiceResolver = null;
        this.gameState.choice = null;
    }
}
