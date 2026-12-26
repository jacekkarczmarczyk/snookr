import { reactive, toRaw, watch } from 'vue';
import { bus } from './bus';
import { DEFAULT_REDS, DEFAULT_TABLE, hasRedsOption, hasTableOption } from '../table/disciplines';
import { AimPreview } from '../shots/AimPreview';
import type { AimShown } from '../shots/AimPreview';
import { Point } from '../math/Point';
import { AudioPlayer } from '../sound/AudioPlayer';
import { displaySettings, thinkingHidden, trainingDisplay } from './displaySettings';
import type { AimSettings } from './displaySettings';
import { commentatorLevel, crowdLevel, murmurLevel } from '../sound/soundSettings';
import { penLeft, penMoves } from '../drawing';
import type { PenMark, TableAppearance } from '../drawing';
import { cueLaunch } from '../physics/cueLaunch';
import type { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import { GameConfigResolver } from '../table/GameConfigResolver';
import { GameLoader } from '../table/GameLoader';
import { GameStateManager } from './GameStateManager';
import { loadStepsPerSecond, PhysicsClock } from '../physics/physicsClock';
import { getPhysicsTuning, SHOT_POWER_TO_SPEED, tunePhysics } from '../physics/realPhysics';
import type { PhysicsTuning } from '../physics/realPhysics';
import { getPoolVariant } from '../table/poolGames';
import { isPoolTableSize } from '../table/poolTable';
import { getTableShape, setTableShape } from '../table/tableShape';
import type { TableShape } from '../table/tableShape';
import { GameRenderer } from '../table/GameRenderer';
import type { HeldCueBall, PlanOnTable, ThoughtOnTable } from '../table/GameRenderer';
import { ghostBlur, strokeMiss } from '../players/humanAccuracy';
import { HUMAN, isClaudeSeat, seatAccuracy } from '../players/seats';
import type { Seat } from '../players/seats';
import { DEFAULT_RACE_TO, nextBreaker } from './gameState';
import type { BreakOrder, FrameOver, GameState, GameQuestion } from './gameState';
import { snapshotOrder } from './gameRecord';
import type { BallPlace, FiredShot, GameSnapshot, ShotResult } from './gameRecord';
import { isFoulMessage, MatchStats, scoresPoints } from './matchStats';
import { ShotRecorder, getPushedBall, getTouchingBalls, messageDecider } from '../rules';
import type { Shot } from '../rules';
import type { FrameState, RulesContext, Ruleset, ShotCall, ShotChoice, ShotOutcome } from '../rules';
import { TableController } from './TableController';
import type { CurrentGameState, MouseShot } from './TableController';
import { SpinPower } from './SpinPower';
import { Vector } from '../math/Vector';
import { texts } from '../texts/i18n';
import { describeChoices, describeMessage } from '../texts/rulesTexts';
import type { RulesTextContext } from '../texts/rulesTexts';
import { areCallMarksLit, CALL_BLINK_TIME, getAskedMarks, getCallMarks, isCallMissing, pickCall } from './calling';
import { GameClocks } from './GameClocks';
import { TableCrowd } from './TableCrowd';
import { Training } from './Training';
import type { StruckShot } from './Training';

/** Claude against Claude: how long a message with one option stays (ms) */
const CLAUDE_MESSAGE_TIME = 3000;
/** Claude against Claude: how long the end of a frame stays before the next frame (ms) */
const CLAUDE_FRAME_OVER_TIME = 8000;
/** The last shot played again (SNKR-163): how long the cue is shown before it and the balls after it (ms) */
const REPLAY_AIM_TIME = 1000;
const REPLAY_REST_TIME = 1200;
/** How far from the cue ball the cue points then (units of the table) */
const REPLAY_AIM_DISTANCE = 20;
/** How often it is looked whether it may go on: not while it is paused or a ball still falls into its pocket (ms) */
const REPLAY_CHECK = 100;

/** A shot of a training when the balls have stopped (SNKR-233), whoever played it */
export interface TrainingShot extends Omit<StruckShot, 'tuning'> {
    /** Played by Claude, not with the mouse */
    shown: boolean;
    /** What happened */
    shot: Shot<TableBall>;
}

/** The match as it stood when it was left for a while, see startTrial and replayLastShot */
interface MatchStanding {
    balls: BallPlace[];
    currentGameState: CurrentGameState;
    call: ShotCall<TableBall> | null;
    spin: { forward: number; side: number };
    /** The physics of the table to come back; null: as it is */
    tuning: PhysicsTuning | null;
}

/** The shots of a training played again (SNKR-231), and the table to come back after them */
interface TrainingReplay extends Pick<MatchStanding, 'balls' | 'spin'> {
    shots: StruckShot[];
    /** The one played now */
    index: number;
    tuning: PhysicsTuning;
}

export class GameController {
    private static gameId = 0;

    private readonly gameId: number;
    private readonly gameLoader = new GameLoader(new GameConfigResolver());
    private readonly tableRenderer = new GameRenderer();
    private readonly tableController = new TableController();
    private readonly audioPlayer = new AudioPlayer();
    private readonly crowd = new TableCrowd(this.audioPlayer);
    /** The pace of the physics, read once (a change in localStorage counts after a reload) */
    private readonly physicsClock = new PhysicsClock(loadStepsPerSecond());
    private readonly gameState: GameState;
    private snookr: Game | null = null;
    private stateManager!: GameStateManager;
    private breakingPlayer = 0;
    private choiceResolver: ((index: number) => void) | null = null;
    /** The undo question is open */
    private askingUndo = false;
    private readonly clocks: GameClocks;
    /** Told about every shot when the balls stop (the API for the players outside of the page) */
    private readonly shotCompletedListeners: ((shot: Shot, outcome: ShotOutcome<FrameState>, player: number) => void)[] = [];
    private readonly frameCompletedListeners: ((winner: number) => void)[] = [];
    /** The last shot fired: only its frames go on (nextTimeFrame) */
    private rollingShot: ShotRecorder<TableBall> | null = null;
    /** The plan of a player outside of the page (Claude), see showPlan */
    private plan: PlanOnTable | null = null;
    /** The shot this player thinks about now, see showAim */
    private thought: ThoughtOnTable | null = null;
    /** The cue is shown at a shot without the mouse (showAim) */
    private aimShown = false;
    /** What the commentator draws, see showPen */
    private pen: readonly PenMark[] = [];
    /** When a human has declared the shot (performance.now()) */
    private calledAt = -Infinity;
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
    private readonly trainingShotListeners: ((shot: TrainingShot) => void)[] = [];
    /** The shot of the training that rolls now */
    private trainingShot: Omit<TrainingShot, 'shot'> | null = null;
    /** The match is being set up: the game in the state is not the new one yet */
    private startingMatch = false;
    /** The match as it stood before the table was tried, see startTrial */
    private beforeTrial: MatchStanding | null = null;
    /** The table without a match (SNKR-225), see startTraining */
    readonly training: Training;
    /** See replayTraining */
    private trainingReplay: TrainingReplay | null = null;
    /** The last shot of the frame, see replayLastShot */
    private lastShot: StruckShot | null = null;
    private replayTimer: ReturnType<typeof setTimeout> | undefined;
    /** The statistics of the match, shot by shot (SNKR-91) */
    private matchStats = new MatchStats();

    constructor() {
        this.gameId = GameController.gameId = GameController.gameId + 1;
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
            claudeListens: false,
            trial: null,
            training: null,
            canReplayShot: false,
            shotReplayPaused: false,
        }) as GameState;
        watch(() => this.gameState.muted, muted => this.audioPlayer.setMuted(muted));
        // the cue moves aside with the side spin (SNKR-138), whoever sets it
        watch(() => this.gameState.spinPower.getSideSpinPower(), () => this.repaint());
        watch(() => [displaySettings.plan, this.aimSettings().aiming, this.aimSettings().aimingHeld, displaySettings.commentary, this.isCommentatorHeard()], () => this.repaint());
        // the ways of the balls in the shot a human aims change with it
        watch(() => this.gameState.spinPower.getForwardSpinPower(), () => this.aimSettings().aiming !== 'off' && this.repaint());
        // the hall is empty while the table is tried
        watch(() => this.gameState.trial ? 0 : crowdLevel(), volume => this.audioPlayer.setCrowdVolume(volume), { immediate: true });
        watch(() => murmurLevel(this.gameState.game !== null && !this.gameState.trial), volume => this.audioPlayer.setMurmurVolume(volume), { immediate: true });

        this.clocks = new GameClocks(this.gameState, { frameTimeUp: () => this.frameTimeUp(), shotTimeUp: () => this.timeRanOut(), shotTimeSignal: seconds => this.audioPlayer.playClockSignal(seconds) });

        this.training = new Training(this.gameState, {
            game: () => this.getGame(),
            places: () => this.ballPlaces(),
            place: places => this.placeBalls(places),
            rest: () => this.restBalls(),
            repaint: () => this.askRepaint(),
            wipe: () => this.showPen([]),
        });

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
        this.clocks.setMatchClock(clock ? getPoolVariant(gameName, rules)?.shotClock ?? null : null);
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

    /**
     * Opens the table of the game for a training (SNKR-225), without a match: no rules, no score, nobody's turn. It is a
     * trial that never ends: see Training.
     */
    async startTraining(gameName: string, reds: number, table: string, rules = ''): Promise<void> {
        // no game while the table is made ready: nobody is told of a turn
        this.gameState.game = null;
        this.gameState.seats = [HUMAN, HUMAN];
        this.clocks.setMatchClock(null);
        this.startingMatch = true;
        try {
            await this.resetTable(gameName, hasRedsOption(gameName) ? reds : undefined, hasTableOption(gameName) ? table : undefined, rules);
        } finally {
            this.startingMatch = false;
        }
        this.clocks.stop();
        this.gameState.reds = reds;
        this.gameState.table = table;
        this.gameState.rules = rules;
        this.gameState.clock = false;
        this.leaveMatch('free');
        this.training.start(JSON.stringify([gameName, rules, table, reds]));
        this.gameState.game = gameName;
    }

    /** The balls of a training stop at once, no cue is shown; a shot may be played */
    private restBalls(): void {
        this.rollingShot = null;
        this.gameState.trial = 'free';
        this.gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        this.resetShot();
        this.dropCue();
    }

    /** No cue is shown till the mouse aims again; there is none before the table is seen */
    private dropCue(): void {
        if (this.tableRenderer.isMounted()) {
            this.showAim(null);
        }
    }

    /** The mouse on a ball of a training moves it, it does not aim nor play; true: it does so now (SNKR-225) */
    private arrangeBalls(event: MouseEvent): boolean {
        const { training, currentGameState } = this.gameState;
        // the cue drawn back passes over the balls
        if (!training || !this.snookr || currentGameState.playing || !this.tableRenderer.isMounted() || this.tableController.isDraggingCue(currentGameState.shooting)) {
            return false;
        }
        const at = this.tableRenderer.getTablePosition(this.tableRenderer.getPointer(event));
        const before = this.training.hand();
        if (event.type === 'mousemove') {
            this.training.drag(at);
        } else if (event.type === 'mouseup') {
            this.training.release();
        } else if (event.button === 0 && event.target === this.tableRenderer.canvasElement) {
            this.training.grab(at);
        }
        const arranges = before === 'holds' || this.training.hand() !== null;
        if (arranges) {
            this.askRepaint();
        }
        return arranges;
    }

    onPosition(listener: (snapshot: GameSnapshot) => void): void {
        this.positionListeners.push(listener);
    }

    /** Told before the cue ball potted is put back; not told of a shot taken back while the balls rolled */
    onTrainingShot(listener: (shot: TrainingShot) => void): void {
        this.trainingShotListeners.push(listener);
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
            frameElapsed: this.clocks.getFrameElapsed(),
        };
    }

    /**
     * Sets the game up as in the snapshot (SNKR-61: a record, or a position given for a test): the balls, the state
     * of the rules, the score, the frames; in the same game, rules, table and reds only, with the balls at rest. The
     * shots before cannot be undone. Returns the error, null when set up.
     */
    restore(snapshot: GameSnapshot): string | null {
        const game = this.snookr;
        const { currentGameState, rules, table, reds, training } = this.gameState;
        if (training) {
            return 'a training is open, not a match';
        }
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
        this.rememberShot(null);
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
        this.clocks.setFrameElapsed(snapshot.frameElapsed);
        if (this.gameState.shotClock) {
            this.gameState.shotClock.extended = [snapshot.extended[0], snapshot.extended[1]];
        }
        this.plan = null;
        this.startNextShot(snapshot.state, snapshot.inHand);
        this.repaint();
        return null;
    }

    /** The table of the match, for its record (SNKR-195) */
    tableShape(): TableShape {
        return getTableShape(this.getGame());
    }

    /**
     * Puts the game on a table of the shape, that of a record played again (SNKR-195); the function given back puts it
     * on its own table again.
     */
    useTable(shape: TableShape): () => void {
        const game = this.getGame();
        const own = getTableShape(game);
        const put = (each: TableShape): void => {
            // the picture of the table is made anew only for another table
            if (JSON.stringify(each) === JSON.stringify(getTableShape(game))) {
                return;
            }
            setTableShape(game, each);
            if (this.snookr === game) {
                this.tableRenderer.setTable(game.getTable());
                this.repaint();
            }
        };
        put(shape);
        return () => put(own);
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
        const { currentGameState, choice, replay, trial } = this.gameState;
        if (!this.snookr || trial || choice || replay || !currentGameState.shooting) {
            return;
        }
        this.leaveMatch('free');
        this.repaint();
    }

    private leaveMatch(trial: 'free' | 'again'): void {
        const { currentGameState, call, spinPower } = this.gameState;
        this.beforeTrial = {
            balls: this.ballPlaces(),
            currentGameState: { ...currentGameState },
            call: call && toRaw(call),
            spin: { forward: spinPower.getForwardSpinPower(), side: spinPower.getSideSpinPower() },
            tuning: trial === 'again' ? { ...getPhysicsTuning() } : null,
        };
        this.gameState.call = null;
        this.gameState.calling = false;
        this.gameState.trial = trial;
    }

    /**
     * Plays the last shot of the frame again (SNKR-163), as slow as set (displaySettings.replaySlowdown); asked again, from
     * its start. The match goes on from where it stood after endTrial. Like a trial it counts for nothing. Also after the end
     * of the frame; not while the balls roll or a question waits.
     */
    replayLastShot(): void {
        if (this.gameState.trial === 'again') {
            this.endTrial();
        }
        const { currentGameState, choice, replay, trial } = this.gameState;
        const shot = this.lastShot;
        if (!this.snookr || !shot || trial || choice || replay || currentGameState.playing) {
            return;
        }
        this.leaveMatch('again');
        this.strikeAgain(shot);
    }

    /** The balls as they were before the shot, the cue shown at it, then the shot */
    private strikeAgain(shot: StruckShot): void {
        tunePhysics(shot.tuning);
        this.tableRenderer.endFalling();
        this.gameState.shotReplayPaused = false;
        this.placeBalls(shot.balls);
        this.gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        this.gameState.spinPower.setPower(shot.forward, shot.side);
        const speed = Vector.create(shot.speed.x, shot.speed.y);
        this.showAim(this.getGame().getCueBall().getPosition().translate(speed.clone().normalize(REPLAY_AIM_DISTANCE)), 2);
        this.replayAfter(REPLAY_AIM_TIME, () => {
            this.showAim(null);
            this.gameState.spinPower.setPower(shot.forward, shot.side);
            this.shotFired({ speed });
        });
    }

    private replayAfter(time: number, next: () => void): void {
        this.replayTimer = setTimeout(() => {
            if (this.gameState.shotReplayPaused || this.tableRenderer.isFalling()) {
                this.replayAfter(REPLAY_CHECK, next);
            } else {
                next();
            }
        }, time);
    }

    /** The shot played again stands still, or goes on */
    pauseReplay(paused: boolean): void {
        this.gameState.shotReplayPaused = paused && this.gameState.trial === 'again';
    }

    /** Plays the shot of the training before this one (−1) or the next one (1), and those after it */
    stepReplay(by: -1 | 1): void {
        const replay = this.trainingReplay;
        if (replay?.shots[replay.index + by]) {
            replay.index += by;
            this.playReplayedShot(replay);
        }
    }

    /**
     * Plays all the shots of the training since its beginning (restore, rack) again, one after another, each from the balls
     * as they were before it. Asked again, from the first one. Ended by endTrial: then the table is as it was.
     */
    replayTraining(): void {
        const { training, trial, choice, currentGameState, spinPower } = this.gameState;
        if (!this.trainingReplay) {
            const shots = this.training.shots();
            if (!training || trial !== 'free' || choice || currentGameState.playing || !shots.length) {
                return;
            }
            this.trainingReplay = {
                shots,
                index: 0,
                balls: this.ballPlaces(),
                spin: { forward: spinPower.getForwardSpinPower(), side: spinPower.getSideSpinPower() },
                tuning: { ...getPhysicsTuning() },
            };
            this.gameState.trial = 'again';
        }
        this.trainingReplay.index = 0;
        this.playReplayedShot(this.trainingReplay);
    }

    /** How many times slower than the shots are played the balls roll now */
    private slowdown(): number {
        const { trial, shotReplayPaused } = this.gameState;
        return trial !== 'again' ? 1 : shotReplayPaused ? Infinity : displaySettings.replaySlowdown;
    }

    private playReplayedShot({ shots, index }: TrainingReplay): void {
        clearTimeout(this.replayTimer);
        this.rollingShot = null;
        this.gameState.training!.replay = { shot: index + 1, of: shots.length };
        this.strikeAgain(shots[index]);
    }

    private endTrainingReplay(): void {
        const replay = this.trainingReplay;
        if (!replay) {
            return;
        }
        this.dropTrainingReplay();
        this.placeBalls(replay.balls);
        this.restBalls();
        this.gameState.spinPower.setPower(replay.spin.forward, replay.spin.side);
        this.repaint();
    }

    private dropTrainingReplay(): void {
        if (this.trainingReplay) {
            clearTimeout(this.replayTimer);
            tunePhysics(this.trainingReplay.tuning);
            this.trainingReplay = null;
            this.gameState.training!.replay = null;
        }
    }

    private rememberShot(shot: StruckShot | null): void {
        this.lastShot = shot;
        this.gameState.canReplayShot = shot !== null;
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

    /** The match goes on from where it stood; a training has none, only the replay of its shots ends */
    endTrial(): void {
        this.endTrainingReplay();
        const before = this.beforeTrial;
        if (!before || !this.snookr || this.gameState.training) {
            return;
        }
        this.dropTrial();
        this.placeBalls(before.balls);
        this.gameState.call = before.call;
        this.gameState.calling = false;
        this.gameState.currentGameState = before.currentGameState;
        this.gameState.spinPower.setPower(before.spin.forward, before.spin.side);
        this.showAim(null);
    }

    /** The balls of a trial stop at once; where they were before is forgotten */
    private dropTrial(): void {
        this.dropTrainingReplay();
        if (this.beforeTrial) {
            clearTimeout(this.replayTimer);
            if (this.beforeTrial.tuning) {
                tunePhysics(this.beforeTrial.tuning);
            }
            this.rollingShot = null;
            this.beforeTrial = null;
            this.gameState.trial = null;
            this.gameState.training = null;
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
        this.clocks.stop();
        this.cancelChoice();
        if (this.gameState.training) {
            this.training.forget();
        }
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
     * plays while a record is played again. Whoever's turn it is, a human tries the table; in a training not while they wait
     * for the shot asked of Claude (SNKR-233).
     */
    isHumanAtTable(): boolean {
        if (this.gameState.trial) {
            return this.gameState.trial === 'free' && !this.training.isClaudes();
        }
        return !this.gameState.replay && !isClaudeSeat(this.gameState.seats[this.gameState.currentPlayer]);
    }

    initListeners(): void {
        window.addEventListener('mousedown', (event) => {
            if (!this.isHumanAtTable() || this.arrangeBalls(event)) {
                return;
            }
            const { calling, currentGameState } = this.gameState;
            // before the declaration only the cue ball in hand is moved (SNKR-155)
            const callFirst = currentGameState.shooting && isCallMissing(this.gameState) && !(currentGameState.settingCueBall && this.tableController.isPointerOnCueBall());
            if (this.snookr && (calling || callFirst) && event.target === this.tableRenderer.canvasElement) {
                this.gameState.calling = true;
                this.pickCall(this.tableRenderer.getPointer(event));
            } else if (this.snookr && !this.gameState.currentGameState.playing) {
                this.tableController.handleMouseDown(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            this.askRepaint();
        });

        window.addEventListener('mouseup', (event) => {
            if (!this.isHumanAtTable() || this.arrangeBalls(event)) {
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
            if (!this.isHumanAtTable() || this.arrangeBalls(event)) {
                return;
            }
            if (this.snookr) {
                this.tableController.handleMouseMove(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            if (!this.gameState.currentGameState.playing) {
                this.askRepaint();
            }
        });

        window.addEventListener('keydown', ({ which, ctrlKey, target }) => {
            if ((target as Element | null)?.tagName === 'TEXTAREA') {
                // the arrows and Ctrl+Z are for the words being written
                return;
            }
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

        bus.on('tableViewMounted', ({ gameId, containerElement, canvasElement, backgroundImageElement, cueElement }) => {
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

    getGame(): Game {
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
    findGame(): Game | null {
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
    setCall(call: ShotCall<TableBall> | null): void {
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
        this.aimShown = target !== null;
        this.tableController.aimAt(target && this.tableRenderer.getScreenPosition(target), this.tableRenderer, this.snookr.getCueBall(), pull, ghost && this.tableRenderer.getScreenPosition(ghost));
        if (thought) {
            this.askRepaint();
        } else {
            this.repaint();
        }
    }

    private aimSettings(): AimSettings {
        return this.gameState.training ? trainingDisplay : displaySettings;
    }

    /** What is shown of the shot a human aims, null: nothing more than the ghost ball under the mouse */
    private showMouseAim(): AimShown | null {
        const { aiming, aimingHeld } = this.aimSettings();
        const { currentGameState, spinPower } = this.gameState;
        const aim = aiming !== 'off' && !currentGameState.playing && !this.arrangingHand() && this.isHumanAtTable() && !this.isDeclaring() ? this.tableController.getMouseAim(currentGameState) : null;
        if (aiming === 'off' || !aim || (aimingHeld && !aim.held) || !this.tableRenderer.isMounted()) {
            this.aimPreview.clear();
            return null;
        }
        const at = this.tableRenderer.getTablePosition(aim.at);
        return this.aimPreview.show(this.getGame(), { x: at.getX(), y: at.getY() }, { forward: spinPower.getForwardSpinPower(), side: spinPower.getSideSpinPower() }, aiming, performance.now());
    }

    /** The hand of a human over the balls of a training: then there is no cue */
    private arrangingHand(): ReturnType<Training['hand']> {
        return this.gameState.training && !this.gameState.currentGameState.playing && this.isHumanAtTable() ? this.training.hand() : null;
    }

    /** The mouse of a human picks what to declare, it does not aim: they asked for it or have to (SNKR-155, SNKR-226) */
    private isDeclaring(): boolean {
        const { calling, currentGameState } = this.gameState;
        return currentGameState.shooting && this.isHumanAtTable() && (calling || isCallMissing(this.gameState));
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

    /** What the commentator draws at its words (SNKR-158), or Claude in a training (SNKR-233), by the clock of performance.now(); not while the balls roll */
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
        this.rememberShot(null);
        this.getGame().resetGame();
        this.breakingPlayer = breaker;
        this.stateManager.reset();
        this.resetClocks();
        this.startNextShot(this.getRuleset().startFrame(this.breakingPlayer, this.getGame().getBallSet().map(ball => ball)), true);
    }

    private getRuleset(): Ruleset<FrameState, TableBall> {
        return this.getGame().getRuleset();
    }

    private getRulesContext(): RulesContext<TableBall> {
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
        this.stateManager = new GameStateManager(game.getBallSet());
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
            const { settingCueBall, playing, shooting } = this.gameState.currentGameState;
            const isSlow = this.gameState.trial === 'again' && displaySettings.replaySlowdown > 1;
            this.tableRenderer.showMotion(playing && isSlow ? this.physicsClock.getPart() : 1, this.slowdown());
            const hand = this.arrangingHand();
            const held = settingCueBall && !playing ? this.heldCueBall : null;
            // the arrows on the cue ball in hand are for the mouse of a human
            const byMouse = settingCueBall && !isClaudeSeat(this.gameState.seats[this.gameState.currentPlayer]);
            const aimed = this.showMouseAim();
            // the shot asked for: no cue but the one Claude shows
            const claudes = this.gameState.trial === 'free' && this.training.isClaudes();
            this.tableController.repaint(this.tableRenderer, this.snookr.getBallSet(), this.snookr.getCueBall(), { playing, shooting: shooting && !hand && (!claudes || this.aimShown), settingCueBall: byMouse }, blur, this.gameState.spinPower.getSideSpinPower(), held, aimed?.ghost && this.tableRenderer.getScreenPosition(aimed.ghost), this.isDeclaring());
            if (hand) {
                this.tableRenderer.showHand(hand);
            }
            const { call, calling } = this.gameState;
            const now = performance.now();
            if (call?.ball || call?.pocket !== undefined || call?.rails?.length || calling) {
                // a human who has declared aims on a table without marks: they blink and are gone (SNKR-230)
                const sinceCall = this.isHumanAtTable() && !this.isDeclaring() ? now - this.calledAt : 0;
                if (areCallMarksLit(sinceCall)) {
                    this.tableRenderer.paintCall(getCallMarks(this.getGame(), this.gameState));
                }
                if (sinceCall > 0 && sinceCall < CALL_BLINK_TIME) {
                    this.askRepaint();
                }
            }
            const asked = this.gameState.training?.asked;
            if (asked && !playing) {
                this.tableRenderer.paintCall(getAskedMarks(this.getGame(), asked));
            }
            if (claudes && !playing && this.training.isClaudeThinking()) {
                this.tableRenderer.paintWait(this.snookr.getCueBall(), now);
                this.askRepaint();
            }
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

    /** A click while calling: what is called with it, and whether anything is left to call */
    private pickCall(screenPosition: Point): void {
        const { callOptions, call } = this.gameState;
        const picked = callOptions && pickCall(this.getGame(), this.stateManager.getStateOrFail(), callOptions, call, this.tableRenderer.getTablePosition(screenPosition));
        if (picked) {
            this.gameState.call = picked.call;
            this.gameState.calling = !picked.complete;
            this.calledAt = performance.now();
        }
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
    private ballId(ball: TableBall): number {
        return this.getGame().getBallSet().map(each => each).indexOf(ball);
    }

    private resetClocks(): void {
        this.clocks.reset(this.getRuleset().frameSeconds ?? null);
    }

    private startShotClock(state: FrameState): void {
        this.clocks.startShotClock(this.getRuleset().shotClock?.(state, this.clocks.getFrameElapsed()) ?? null);
    }

    /**
     * The frame time is up (Snooker Shootout R1): the rules decide the frame, or a decider follows without the frame
     * clock (R14).
     */
    private frameTimeUp(): void {
        const ruleset = this.getRuleset();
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

    extendShotClock(): void {
        this.clocks.extendShotClock();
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
    nextTimeFrame(shotData: ShotRecorder<TableBall>): void {
        // the frame of a shot before, come late (a hidden tab): it must not play and judge the one rolling now (SNKR-150)
        if (this.rollingShot !== shotData) {
            return;
        }
        if (!this.gameState.currentGameState.playing) {
            this.repaint();
            return;
        }

        const steps = this.physicsClock.stepsDue(performance.now(), 1 / this.slowdown());
        for (let step = 0; step < steps && this.gameState.currentGameState.playing; step++) {
            this.physicsStep(shotData);
        }

        this.repaint();
        if (this.gameState.currentGameState.playing) {
            window.requestAnimationFrame(() => this.nextTimeFrame(shotData));
        }
    }

    private physicsStep(shotData: ShotRecorder<TableBall>): void {
        const state = this.stateManager.getStateOrFail();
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
        this.crowd.step(this.getGame(), shotData, timeFrameData, alreadyTouched, () => this.getRuleset().judge(state, shotData));

        if (this.getGame().getBallSet().allStopped()) {
            this.shotCompleted(shotData);
        }
    }

    setCueBallPosition({ position }: { position: Point }): void {
        this.getGame().setCueBallPosition(position);
    }

    shotFired({ speed: aimed, deviation }: MouseShot): void {
        const { trial } = this.gameState;
        if (trial === 'shown') {
            this.gameState.trial = 'free';
        }
        const frameState = this.stateManager.getStateOrFail();
        const { call } = this.gameState;
        this.crowd.shotFired(this.getGame(), frameState, call);
        if (!trial) {
            // the frame clock starts with the opening stroke (Snooker Shootout R1)
            this.clocks.frameStarted();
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
        const struck: StruckShot = {
            balls: this.ballPlaces(),
            speed: { x: speed.getX(), y: speed.getY() },
            forward: this.gameState.spinPower.getForwardSpinPower(),
            side: this.gameState.spinPower.getSideSpinPower(),
            tuning: { ...getPhysicsTuning() },
        };
        if (!trial) {
            this.rememberShot(struck);
        }
        if (this.gameState.training && trial !== 'again') {
            this.training.shotFired(struck);
            this.trainingShot = { ...struck, shown: trial === 'shown' };
        }
        const touchingBalls = getTouchingBalls(cueBall, this.getGame().getBallSet());
        const shotData = new ShotRecorder<TableBall>(touchingBalls, getPushedBall(cueBall, touchingBalls, launch.shot));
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
    private trialCompleted({ balls }: { balls: BallPlace[] }, shot: Shot<TableBall>): void {
        if (this.gameState.trial === 'again') {
            this.gameState.currentGameState = { playing: false, shooting: false, settingCueBall: false };
            const replay = this.trainingReplay;
            // after the last one the balls stay for the player to look at, till endTrial
            if (replay && replay.index < replay.shots.length - 1) {
                this.replayAfter(REPLAY_REST_TIME, () => this.stepReplay(1));
            }
            return;
        }
        if (this.gameState.training) {
            const struck = this.trainingShot;
            if (struck) {
                this.trainingShotListeners.forEach(listener => listener({ ...struck, shot }));
            }
            this.training.shotCompleted();
        } else if (this.getGame().getCueBall().isPotted()) {
            this.placeBalls(balls);
        }
        this.gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        this.resetShot();
        this.repaint();
    }

    shotCompleted(shotData: Shot<TableBall>): void {
        if (this.beforeTrial) {
            this.trialCompleted(this.beforeTrial, shotData);
            return;
        }
        const player = this.stateManager.getPlayer();
        const state = this.stateManager.getStateOrFail();
        const outcome = this.getRuleset().evaluate(state, shotData, this.getRulesContext());
        this.crowd.shotCompleted(this.getGame(), state, shotData, outcome);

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
    private continuePlay({ choices, message }: ShotOutcome<FrameState, TableBall>): void {
        const play = (choice: ShotChoice<FrameState, TableBall>): void => {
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
        this.rememberShot(null);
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
     * Asks whether to end the match (the training) and go back to the menu; resolves with true when the players agree (at
     * once when the match is over).
     */
    confirmLeave(): Promise<boolean> {
        if (this.gameState.winner !== null) {
            return Promise.resolve(true);
        }
        if (this.gameState.choice) {
            // another question is open: the menu button waits for it
            return Promise.resolve(false);
        }
        if (this.gameState.trial === 'again') {
            this.endTrial();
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
            title: this.gameState.training ? ui.training.leaveTitle : ui.leaveTitle,
            description: this.gameState.training ? ui.training.leaveDescription : ui.leaveDescription,
            options: [ui.backToMenu, this.gameState.training ? ui.training.stay : ui.playOn],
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

        this.clocks.stop();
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
            const goOn = (): void => {
                if (toRaw(this.gameState.frameOver) !== frameOver) {
                    return;
                }
                if (this.gameState.trial) {
                    // its last shot is watched again
                    window.setTimeout(goOn, CLAUDE_FRAME_OVER_TIME);
                } else {
                    this.continueMatch();
                }
            };
            window.setTimeout(goOn, CLAUDE_FRAME_OVER_TIME);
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
    private ask(choice: GameQuestion): Promise<number> {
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
