import { reactive, watch } from 'vue';
import { bus } from '../bus';
import type { Point } from './Point';
import { SnookrAudioPlayer } from './SnookrAudioPlayer';
import type { SnookrGame } from './SnookrGame';
import { SnookrGameConfigResolver } from './SnookrGameConfigResolver';
import { SnookrGameLoader } from './SnookrGameLoader';
import { SnookrGameStateManager } from './SnookrGameStateManager';
import { SnookrRenderer } from './SnookrRenderer';
import type { SnookrRule } from './SnookrRule';
import { SnookrRuleFrameOver } from './SnookrRuleFrameOver';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import { SnookrShotData } from './SnookrShotData';
import { SnookrTableController } from './SnookrTableController';
import type { CurrentGameState } from './SnookrTableController';
import { describeBallOn, describeFoul } from './snookrTexts';
import { SpinPower } from './SpinPower';
import type { Vector } from './Vector';

export interface PlayerState {
    name: string;
    score?: number;
    breakValue?: number;
    framesWon?: number;
}

export type SnookrScreen = 'welcome' | 'game';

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
    screen: SnookrScreen;
    players: [PlayerState, PlayerState];
    spinPower: SpinPower;
    currentGameState: CurrentGameState;
    isSnooker: boolean;
    isFreeBall: boolean;
    currentRule: string;
    currentPlayer: number;
    /** The match is won by the first player to win this number of frames */
    raceTo: number;
    /** Index of the player who won the match, null while the match goes on */
    winner: number | null;
    /** Dialog waiting for the players' answer, null when there is none */
    choice: SnookrChoice | null;
    muted: boolean;
}

/** After this many misses in a row the balls are no longer put back */
const MAX_MISSES = 3;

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

    constructor() {
        this.gameId = SnookrController.gameId = SnookrController.gameId + 1;
        this.tableController.onCueBallPositionChanged(this.setCueBallPosition.bind(this));
        this.tableController.onShotFired(this.shotFired.bind(this));
        this.tableRenderer.setRepaintCallback(() => this.repaint());

        this.audioPlayer.playBackgroundSilence();
        this.gameState = reactive<GameState>({
            screen: 'welcome',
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
            currentRule: '',
            currentPlayer: -1,
            raceTo: DEFAULT_RACE_TO,
            winner: null,
            choice: null,
            muted: this.audioPlayer.isMuted(),
        }) as GameState;
        watch(() => this.gameState.muted, muted => this.audioPlayer.setMuted(muted));

        this.initListeners();
        this.openHashGame();
    }

    /**
     * A game named in the address (e.g. #regular) starts right away, without the welcome screen.
     */
    private openHashGame(): void {
        const gameName = window.location.hash.replace(/[^a-z]/g, '');
        if (gameName) {
            const [player0, player1] = this.gameState.players;
            void this.startMatch(gameName, [player0.name, player1.name], this.gameState.raceTo);
        } else {
            this.showWelcome();
        }
    }

    async startMatch(gameName: string, playerNames: [string, string], raceTo: number): Promise<void> {
        this.gameState.players[0].name = playerNames[0];
        this.gameState.players[1].name = playerNames[1];
        this.gameState.raceTo = raceTo;
        await this.resetTable(gameName);
        this.gameState.screen = 'game';
    }

    showWelcome(): void {
        this.cancelChoice();
        this.snookr = null;
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        this.gameState.winner = null;
        this.gameState.screen = 'welcome';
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

        window.addEventListener('hashchange', () => this.openHashGame());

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
                    if (ctrlKey && this.snookr && this.stateManager.canPopState() && confirm('Undo?')) {
                        this.gameState.currentGameState.playing = false;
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

    async resetTable(gameName: string): Promise<void> {
        const game = await this.gameLoader.load(gameName);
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

        // todo
        this.gameState.isSnooker = false;

        this.gameState.currentGameState = currentGameState;
    }

    repaint(): void {
        if (this.snookr) {
            this.tableController.repaint(this.tableRenderer, this.snookr.getBallSet(), this.snookr.getCueBall(), this.gameState.currentGameState);
        }
    }

    private startNextShot(nextRule: SnookrRule, settingCueBall: boolean): void {
        if (nextRule instanceof SnookrRuleFrameOver) {
            this.gameCompleted();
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
        this.tableRenderer.startShot(this.getGame().getBallSet());
        cueBall.setSpeed(speed);
        cueBall.setForwardSpin(forwardSpin);
        cueBall.setSideSpin(sideSpin);
        this.gameState.currentGameState.playing = true;
        this.gameState.currentGameState.shooting = false;
        this.gameState.currentGameState.settingCueBall = false;
        this.nextTimeFrame(new SnookrShotData);
    }

    shotCompleted(shotData: SnookrShotData): void {
        const rule = this.stateManager.getRuleOrFail();
        const points = rule.getPoints(shotData);
        const ballsToUnpot = rule.getBallsToUnpot(shotData);
        const ballsUnpotted = this.getGame().getBallSet().unpotted();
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

        const options: { label: string; play: () => void }[] = [{
            label: `${incomingName} gra: ${describeBallOn(nextRule)}${ballInHand}`,
            play: () => {
                this.missCount = 0;
                this.startNextShot(nextRule, settingCueBall);
            },
        }, {
            label: `${offenderName} gra ponownie z tej pozycji: ${describeBallOn(nextRule)}${ballInHand}`,
            play: () => {
                this.missCount = 0;
                this.startNextShot(nextRule.forPlayer(offender), settingCueBall);
            },
        }];

        if (!rule.isBallOnHitFirst(shotData) && this.missCount < MAX_MISSES) {
            options.push({
                label: `Miss ${this.missCount + 1}/${MAX_MISSES}: bile wracają, ${offenderName} gra ponownie`,
                play: () => {
                    this.missCount++;
                    this.stateManager.restoreBallsBeforeShot();
                    this.startNextShot(rule, false);
                    this.repaint();
                },
            });
        }

        // nothing can be played until the players answer
        this.gameState.currentGameState = {
            playing: false,
            shooting: false,
            settingCueBall: false
        };
        void this.ask({
            title: `Faul: ${offenderName} · decyduje ${incomingName}`,
            description: `${describeFoul(rule, shotData)}.\n${incomingName}: +${foulPoints} pkt`,
            options: options.map(option => option.label),
        }).then(index => options[index].play());
    }

    gameCompleted(): void {
        const [player0, player1] = this.gameState.players;
        const [score0, score1] = this.stateManager.getScore();
        player0.framesWon = (player0.framesWon ?? 0) + Number(score0 > score1);
        player1.framesWon = (player1.framesWon ?? 0) + Number(score1 > score0);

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
        this.choiceResolver = null;
        this.gameState.choice = null;
    }
}
