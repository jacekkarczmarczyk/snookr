import { reactive, watch } from 'vue';
import { bus } from '../bus';
import { DEFAULT_REDS, DEFAULT_TABLE, hasRedsOption, hasTableOption } from '../vue/snookrGames';
import type { Point } from './Point';
import { SnookrAudioPlayer } from './SnookrAudioPlayer';
import type { SnookrGame } from './SnookrGame';
import { SnookrGameConfigResolver } from './SnookrGameConfigResolver';
import { SnookrGameLoader } from './SnookrGameLoader';
import { SnookrGameStateManager } from './SnookrGameStateManager';
import { SnookrRenderer } from './SnookrRenderer';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleFrameOver } from './SnookrRuleFrameOver';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import { SnookrShotData } from './SnookrShotData';
import { SnookrTableController } from './SnookrTableController';
import type { CurrentGameState } from './SnookrTableController';
import { getFoulOptions, MAX_MISSES } from './snookrFoulOptions';
import type { FoulOption } from './snookrFoulOptions';
import { getPointsRemaining, getSnookersRequired, isFrameBall } from './snookrFrameInfo';
import { applyPlayingAway, getPushedBall, getTouchingBalls } from './snookrTouchingBall';
import { describeBallOn, describeFoul } from './snookrTexts';
import { SpinPower } from './SpinPower';
import type { Vector } from './Vector';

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
}

export interface GameState {
    /** Name of the game on the table (e.g. regular), null when no match is played */
    game: string | null;
    players: [PlayerState, PlayerState];
    spinPower: SpinPower;
    currentGameState: CurrentGameState;
    /** The player at the table is snookered */
    isSnooker: boolean;
    isFreeBall: boolean;
    /** The cue ball is touching a ball */
    touchingBall: boolean;
    /** Potting the ball on leaves the opponent needing snookers */
    isFrameBall: boolean;
    /** Snookers each player needs to be able to draw level */
    snookersRequired: [number, number];
    currentRule: string;
    currentPlayer: number;
    /** The match is won by the first player to win this number of frames */
    raceTo: number;
    /** Number of reds chosen for the match (used by the games with the choice, see hasRedsOption) */
    reds: number;
    /** Table chosen for the match, e.g. 12 or 9p (used by the games with the choice, see hasTableOption) */
    table: string;
    /** Index of the player who won the match, null while the match goes on */
    winner: number | null;
    /** Dialog waiting for the players' answer, null when there is none */
    choice: SnookrChoice | null;
    muted: boolean;
}

export const DEFAULT_PLAYER_NAMES: [string, string] = ['Gracz 1', 'Gracz 2'];
export const DEFAULT_RACE_TO = 4;

export class SnookrController {
    private static gameId = 0;

    private readonly gameId: number;
    private readonly gameLoader = new SnookrGameLoader(new SnookrGameConfigResolver());
    private readonly tableRenderer = new SnookrRenderer();
    private readonly tableController = new SnookrTableController();
    private readonly audioPlayer = new SnookrAudioPlayer();
    private readonly gameState: GameState;
    private snookr: SnookrGame | null = null;
    private stateManager!: SnookrGameStateManager;
    private breakingPlayer = 0;
    private choiceResolver: ((index: number) => void) | null = null;
    /** Misses in a row after which the balls were put back */
    private missCount = 0;
    /** The undo question is open */
    private askingUndo = false;

    constructor() {
        this.gameId = SnookrController.gameId = SnookrController.gameId + 1;
        this.tableController.onCueBallPositionChanged(this.setCueBallPosition.bind(this));
        this.tableController.onShotFired(this.shotFired.bind(this));
        this.tableRenderer.setRepaintCallback(() => this.repaint());

        this.audioPlayer.playBackgroundSilence();
        this.gameState = reactive<GameState>({
            game: null,
            players: [{
                name: DEFAULT_PLAYER_NAMES[0]
            }, {
                name: DEFAULT_PLAYER_NAMES[1]
            }],
            spinPower: new SpinPower(),
            currentGameState: {
                playing: false,
                shooting: false,
                settingCueBall: false
            },
            isSnooker: false,
            isFreeBall: false,
            touchingBall: false,
            isFrameBall: false,
            snookersRequired: [0, 0],
            currentRule: '',
            currentPlayer: -1,
            raceTo: DEFAULT_RACE_TO,
            reds: DEFAULT_REDS,
            table: DEFAULT_TABLE,
            winner: null,
            choice: null,
            muted: this.audioPlayer.isMuted(),
        }) as GameState;
        watch(() => this.gameState.muted, muted => this.audioPlayer.setMuted(muted));

        this.initListeners();
    }

    async startMatch(gameName: string, playerNames: [string, string], raceTo: number, reds: number, table: string): Promise<void> {
        this.gameState.players[0].name = playerNames[0];
        this.gameState.players[1].name = playerNames[1];
        this.gameState.raceTo = raceTo;
        await this.resetTable(gameName, hasRedsOption(gameName) ? reds : undefined, hasTableOption(gameName) ? table : undefined);
        this.gameState.reds = reds;
        this.gameState.table = table;
        this.gameState.game = gameName;
    }

    /**
     * Ends the match (back to the welcome screen).
     */
    showWelcome(): void {
        this.cancelChoice();
        this.snookr = null;
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        this.gameState.winner = null;
        this.gameState.game = null;
    }

    initListeners(): void {
        const repaint = this.repaint.bind(this);

        window.addEventListener('mousedown', (event) => {
            if (this.snookr && !this.gameState.currentGameState.playing) {
                this.tableController.handleMouseDown(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            window.requestAnimationFrame(repaint);
        });

        window.addEventListener('mouseup', (event) => {
            if (this.snookr) {
                this.tableController.handleMouseUp(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            if (!this.gameState.currentGameState.playing) {
                window.requestAnimationFrame(repaint);
            }
        });

        window.addEventListener('mousemove', (event) => {
            if (this.snookr) {
                this.tableController.handleMouseMove(event, this.tableRenderer, this.snookr.getCueBall(), this.gameState.currentGameState);
            }
            if (!this.gameState.currentGameState.playing) {
                window.requestAnimationFrame(repaint);
            }
        });

        window.addEventListener('keydown', ({ which, ctrlKey }) => {
            switch (which) {
                case 37:
                    if (!this.gameState.currentGameState.playing) {
                        this.gameState.spinPower.changeSideSpinPower(-1 / 12);
                    }
                    break;
                case 39:
                    if (!this.gameState.currentGameState.playing) {
                        this.gameState.spinPower.changeSideSpinPower(1 / 12);
                    }
                    break;
                case 40:
                    if (!this.gameState.currentGameState.playing) {
                        this.gameState.spinPower.changeForwardSpinPower(-1 / 12);
                    }
                    break;
                case 38:
                    if (!this.gameState.currentGameState.playing) {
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

    resetShot(): void {
        this.gameState.spinPower.clear();
    }

    resetGame(): void {
        this.getGame().resetGame();
        this.breakingPlayer = 1 - this.breakingPlayer;
        this.stateManager.reset();
        this.missCount = 0;
        this.startNextShot(this.getGame().getInitialRule(this.breakingPlayer), true);
    }

    resetMatch(): void {
        this.gameState.winner = null;
        this.gameState.players[0].framesWon = 0;
        this.gameState.players[1].framesWon = 0;

        this.breakingPlayer = Math.floor(Math.random() * 2);
        this.resetGame();
    }

    async resetTable(gameName: string, reds?: number, table?: string): Promise<void> {
        const game = await this.gameLoader.load(gameName, reds, table);
        this.cancelChoice();
        this.snookr = game;
        this.stateManager = new SnookrGameStateManager(game.getBallSet());
        this.resetMatch();

        this.tableRenderer.setTable(game.getTable());
        this.tableRenderer.setResourceLoader(game.getResourceLoader());
        this.tableController.setPositionValidator(game.validateCueBallPosition.bind(game));
        this.repaint();
    }

    updateGameState(currentGameState: CurrentGameState): void {
        this.gameState.players[0].score = this.stateManager.getScore()[0];
        this.gameState.players[1].score = this.stateManager.getScore()[1];

        this.gameState.players[0].breakValue = this.stateManager.getBreakScore()[0];
        this.gameState.players[1].breakValue = this.stateManager.getBreakScore()[1];

        this.gameState.currentPlayer = this.stateManager.getPlayer();
        this.gameState.currentRule = this.stateManager.getRule()?.toString() ?? '';
        this.gameState.isFreeBall = this.stateManager.getRule() instanceof SnookrRuleFreeBall;

        this.gameState.currentGameState = currentGameState;
        this.updateTableInfo();
    }

    /**
     * Indicators of the position: snookered, touching ball, frame ball, snookers required.
     */
    private updateTableInfo(): void {
        const rule = this.stateManager.getRule();
        const ballSet = this.getGame().getBallSet();
        const unpotted = ballSet.unpotted();
        const inHand = this.gameState.currentGameState.settingCueBall;
        const scores = this.stateManager.getScore();

        if (!rule || rule instanceof SnookrRuleFrameOver) {
            this.gameState.isSnooker = false;
            this.gameState.touchingBall = false;
            this.gameState.isFrameBall = false;
            this.gameState.snookersRequired = [0, 0];
            return;
        }

        const ballsOn = unpotted.filter(ball => ball.getBallType() !== 'white' && rule.isBallOn(ball));
        // with the cue ball in hand the player chooses the position
        this.gameState.isSnooker = !inHand && ballsOn.count() > 0 && SnookrRule.isSnookered(unpotted, ballsOn);
        this.gameState.touchingBall = !inHand && getTouchingBalls(this.getGame().getCueBall(), ballSet).length > 0;

        const pointsRemaining = getPointsRemaining(rule, unpotted);
        const player = rule.getPlayer();
        this.gameState.isFrameBall = isFrameBall(rule, scores[player], scores[1 - player], pointsRemaining);
        this.gameState.snookersRequired = [
            getSnookersRequired(scores[0], scores[1], pointsRemaining),
            getSnookersRequired(scores[1], scores[0], pointsRemaining),
        ];
    }

    repaint(): void {
        if (this.snookr) {
            this.tableController.repaint(this.tableRenderer, this.snookr.getBallSet(), this.snookr.getCueBall(), this.gameState.currentGameState);
        }
    }

    private startNextShot(nextRule: SnookrRule, settingCueBall: boolean): void {
        if (nextRule instanceof SnookrRuleFrameOver) {
            const [score0, score1] = this.stateManager.getScore();
            if (score0 === score1) {
                this.playRespottedBlack(score0);
            } else {
                this.gameCompleted();
            }
            return;
        }

        this.stateManager.setRule(nextRule);
        this.updateGameState({
            playing: false,
            shooting: true,
            settingCueBall
        });
        this.resetShot();
    }

    nextTimeFrame(shotData: SnookrShotData): void {
        this.repaint();

        if (!this.gameState.currentGameState.playing) {
            return;
        }

        const rule = this.stateManager.getRuleOrFail();
        const timeFrameData = this.getGame().getPhysics().recalculatePositions(this.getGame().getBallSet(), 1);
        this.tableRenderer.advanceFrame(this.getGame().getBallSet());
        const alreadyPotted = !!shotData.getBallsPotted().count();
        const alreadyTouched = !!shotData.getFirstTouched();
        shotData.update(timeFrameData);

        if (timeFrameData.getBallHitsBallPower()) {
            this.audioPlayer.playBallHitsBall(timeFrameData.getBallHitsBallPower());
        }

        if (timeFrameData.getBallsPotted().count()) {
            this.audioPlayer.playBallHitsPocket();

            if (!alreadyPotted && timeFrameData.getBallsPotted().count() && rule.getPoints(shotData) > 0) {
                this.audioPlayer.playApplause();
            }
            if (!alreadyPotted && timeFrameData.getBallsPotted().count() && rule.getPoints(shotData) < 0) {
                this.audioPlayer.playDisappointment();
            }
        }

        if (!alreadyTouched && timeFrameData.getFirstTouched() && rule.getPoints(shotData) < 0) {
            this.audioPlayer.playDisappointment();
        }

        if (this.getGame().getBallSet().allStopped()) {
            applyPlayingAway(rule, shotData);
            if (!shotData.getFirstTouched()) {
                this.audioPlayer.playDisappointment();
            }
            this.shotCompleted(shotData);
        }

        window.requestAnimationFrame(() => this.nextTimeFrame(shotData));
    }

    setCueBallPosition({ position }: { position: Point }): void {
        this.getGame().setCueBallPosition(position);
    }

    shotFired({ speed }: { speed: Vector }): void {
        this.stateManager.pushState();

        const physics = this.getGame().getPhysics();
        const shotPower = Math.min(physics.getSetting('maxShotPower'), speed.getLength());
        speed = speed.clone().normalize(shotPower);
        const forwardSpin = speed.clone().scale(this.gameState.spinPower.getForwardSpinPower() * Math.sqrt(shotPower) * physics.getSetting('forwardSpinScale'));
        const sideSpin = -this.gameState.spinPower.getSideSpinPower() * shotPower * physics.getSetting('sideSpinScale');

        this.audioPlayer.playCueHitsBall(shotPower / physics.getSetting('maxShotPower'));

        const cueBall = this.getGame().getCueBall();
        const touchingBalls = getTouchingBalls(cueBall, this.getGame().getBallSet());
        const shotData = new SnookrShotData(touchingBalls, getPushedBall(cueBall, touchingBalls, speed));
        this.tableRenderer.startShot(this.getGame().getBallSet());
        cueBall.setSpeed(speed);
        cueBall.setForwardSpin(forwardSpin);
        cueBall.setSideSpin(sideSpin);
        this.gameState.currentGameState.playing = true;
        this.gameState.currentGameState.shooting = false;
        this.gameState.currentGameState.settingCueBall = false;
        this.gameState.touchingBall = false;
        this.nextTimeFrame(shotData);
    }

    shotCompleted(shotData: SnookrShotData): void {
        const rule = this.stateManager.getRuleOrFail();
        const ballsUnpotted = this.getGame().getBallSet().unpotted();
        if (rule instanceof SnookrRuleFreeBall) {
            shotData.setFreeBallSnooker(rule.leavesSnookerBehindNominatedBall(shotData, ballsUnpotted, rule.getFollowingRule(shotData, ballsUnpotted)));
        }
        const points = rule.getPoints(shotData);
        const ballsToUnpot = rule.getBallsToUnpot(shotData);
        const nextRule = rule.getFollowingRule(shotData, ballsUnpotted);
        const settingCueBall = !!ballsToUnpot.first('white');

        this.getGame().unpotBalls(ballsToUnpot);

        this.stateManager.setResult(shotData);

        if (points >= 0 || nextRule instanceof SnookrRuleFrameOver) {
            this.missCount = 0;
            this.startNextShot(nextRule, settingCueBall);
        } else {
            this.askAfterFoul(rule, shotData, -points, nextRule, settingCueBall);
        }
    }

    /**
     * After a foul the other player decides: play from the position, let the offender play again from it, or - after
     * a miss (the ball on not hit first), at most MAX_MISSES times in a row - put the balls back and let the offender
     * play again.
     */
    private askAfterFoul(rule: SnookrRule, shotData: SnookrShotData, foulPoints: number, nextRule: SnookrRule, settingCueBall: boolean): void {
        const offender = rule.getPlayer();
        const incoming = 1 - offender;
        const [offenderName, incomingName] = [this.gameState.players[offender].name, this.gameState.players[incoming].name];
        const ballInHand = settingCueBall ? ', bila w ręku' : '';
        const options = getFoulOptions(rule, shotData, nextRule, settingCueBall, this.missCount);
        const labels = options.map(option => {
            switch (option.kind) {
                case 'incoming':
                    return `${incomingName} gra: ${describeBallOn(option.rule)}${ballInHand}`;
                case 'offenderAgain':
                    return `${offenderName} gra ponownie z tej pozycji: ${describeBallOn(option.rule)}${ballInHand}`;
                case 'restore':
                    return `Miss ${this.missCount + 1}/${MAX_MISSES}: bile wracają, ${offenderName} gra ponownie`;
            }
        });
        const play = (option: FoulOption): void => {
            if (option.kind === 'restore') {
                this.missCount++;
                this.stateManager.restoreBallsBeforeShot();
            } else {
                this.missCount = 0;
            }
            this.startNextShot(option.rule, option.settingCueBall);
            this.repaint();
        };

        // nothing can be played until the players answer
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        void this.ask({
            title: `Faul: ${offenderName} · decyduje ${incomingName}`,
            description: `${describeFoul(rule, shotData)}.\n${incomingName}: +${foulPoints} pkt`,
            options: labels,
        }).then(index => play(options[index]));
    }

    /**
     * A tie at the end of the frame: the black is re-spotted and a drawn player plays it with the cue ball in hand;
     * the first score or foul decides the frame.
     */
    private playRespottedBlack(score: number): void {
        const rule = new SnookrRuleExpectingColor(Math.floor(Math.random() * 2), 'black');
        this.missCount = 0;
        this.getGame().respotBlack();
        this.stateManager.setRule(rule);
        // the score of the tie is shown; nothing can be played until the players answer
        this.updateGameState({
            playing: false,
            shooting: false,
            settingCueBall: false
        });
        this.repaint();
        void this.ask({
            title: `Remis ${score}:${score} · gra o czarną`,
            description: `Czarna wraca na swoje miejsce. Losowanie: zaczyna ${this.gameState.players[rule.getPlayer()].name}, z bilą w ręku.\nWbicie albo faul kończy frejma.`,
            options: ['Graj'],
        }).then(() => this.startNextShot(rule, true));
    }

    /**
     * Ctrl+Z: asks in the dialog whether to take the last shot back. Not while the balls are rolling; a question
     * already open (e.g. after a foul) comes back when the players do not undo.
     */
    private askUndo(): void {
        if (!this.snookr || !this.stateManager.canPopState() || this.gameState.currentGameState.playing || this.askingUndo) {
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
        void this.ask({
            title: 'Cofnąć uderzenie?',
            description: 'Bile i wynik wrócą do stanu sprzed ostatniego uderzenia.',
            options: ['Cofnij', 'Graj dalej'],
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
        this.missCount = 0;
        this.stateManager.popState();
        this.resetShot();
        this.updateGameState({
            shooting: true,
            playing: false,
            settingCueBall: false
        });
        this.repaint();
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
        return this.ask({
            title: 'Przerwać mecz?',
            description: 'Mecz się skończy bez wyniku, wrócicie do menu.',
            options: ['Wróć do menu', 'Graj dalej'],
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
        const rule = this.stateManager.getRule();
        if (!this.snookr || !rule || !this.gameState.currentGameState.shooting || this.gameState.choice) {
            return;
        }
        const player = rule.getPlayer();
        const [name, opponentName] = [this.gameState.players[player].name, this.gameState.players[1 - player].name];
        const shotState = this.gameState.currentGameState;
        // nothing can be played until the players answer
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        void this.ask({
            title: `${name} poddaje frejma?`,
            description: `Frejma wygrywa ${opponentName}, bez względu na wynik.`,
            options: ['Poddaj frejma', 'Graj dalej'],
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
     * @param winner the player who gets the frame regardless of the score (the opponent conceded)
     */
    gameCompleted(winner: number | null = null): void {
        const [player0, player1] = this.gameState.players;
        const [score0, score1] = this.stateManager.getScore();
        player0.framesWon = (player0.framesWon ?? 0) + Number(winner === null ? score0 > score1 : winner === 0);
        player1.framesWon = (player1.framesWon ?? 0) + Number(winner === null ? score1 > score0 : winner === 1);

        if (Math.max(player0.framesWon, player1.framesWon) >= this.gameState.raceTo) {
            // the match result is shown over the table until the player goes back to the menu
            this.gameState.currentGameState = {
                playing: false,
                shooting: false,
                settingCueBall: false
            };
            this.gameState.winner = player0.framesWon > player1.framesWon ? 0 : 1;
        } else {
            this.resetGame();
        }
    }

    /**
     * Shows the question in a dialog, resolves with the index of the chosen option; the promise is never settled if
     * the question is cancelled (undo, back to the menu, another game).
     */
    private ask(choice: SnookrChoice): Promise<number> {
        return new Promise(resolve => {
            this.choiceResolver = resolve;
            this.gameState.choice = choice;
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
