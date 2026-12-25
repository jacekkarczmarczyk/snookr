import { claudeAway, claudeWaits } from '../players/seats';
import type { GameState } from './gameState';
import type { ShotClock } from '../rules';

/** The seconds left on the shot clock when it gives a signal (SNKR-227) */
const SIGNALS = [1, 2, 3, 4, 5, 10];

/**
 * The shot clock and the clock of the frame (they are shown from the state of the game): when they run, and what
 * happens when the time is up.
 */
export class GameClocks {
    /** The interval counting them down */
    private clockTimer: number | null = null;
    /** The shot clock the players chose for the pool match (the rules may have their own, see startShotClock) */
    private matchClock: ShotClock | null = null;
    /** Seconds of the frame played on the frame clock */
    private frameElapsed = 0;
    /** The frame clock runs: from the opening stroke until the time is up */
    private frameClockRunning = false;

    constructor(private readonly gameState: GameState, private readonly events: { frameTimeUp: () => void; shotTimeUp: () => void; shotTimeSignal: (seconds: number) => void }) {
    }

    setMatchClock(clock: ShotClock | null): void {
        this.matchClock = clock;
    }

    getFrameElapsed(): number {
        return this.frameElapsed;
    }

    setFrameElapsed(seconds: number): void {
        this.frameElapsed = seconds;
    }

    /**
     * A new frame: the frame clock of the rules (it starts with the opening stroke), nobody has taken the extension
     * of the shot clock yet.
     */
    reset(frameSeconds: number | null): void {
        this.stop();
        this.frameElapsed = 0;
        this.frameClockRunning = false;
        this.gameState.frameClock = frameSeconds;
        this.gameState.shotClock = null;
    }

    /** The opening stroke (Snooker Shootout R1); nothing changes with the next ones */
    frameStarted(): void {
        this.frameClockRunning = this.gameState.frameClock !== null;
    }

    /**
     * The shot clock starts when the balls come to rest (WEPF 6j, Snooker Shootout R4): the clock of the rules, or
     * the one the players chose for the match.
     */
    startShotClock(ofRules: ShotClock | null): void {
        const clock = ofRules ?? this.matchClock;
        const extended = this.gameState.shotClock?.extended ?? [false, false];
        this.gameState.shotClock = clock ? { remaining: clock.seconds, extension: clock.extension, extended } : null;
        if (this.clockTimer === null && (clock || this.gameState.frameClock !== null)) {
            let last = performance.now();
            this.clockTimer = window.setInterval(() => {
                const now = performance.now();
                this.tick((now - last) / 1000);
                last = now;
            }, 100);
        }
    }

    /**
     * The clocks stop while a question is open; the shot clock runs only while the player may shoot, the frame clock
     * also while the balls roll. When the frame time is up the stroke being played is completed (Snooker Shootout
     * R11) and the frame ends once the balls are at rest. They wait while Claude to play is not connected (SNKR-102) or
     * held back (SNKR-153), while it lets the commentator end a sentence (SNKR-175) and while a record is played again.
     */
    private tick(elapsed: number): void {
        const { shotClock, frameClock, currentGameState, choice, replay, trial, claudeListens } = this.gameState;
        if (choice || replay || trial || claudeListens || claudeAway(this.gameState, this.gameState.currentPlayer) || claudeWaits(this.gameState)) {
            return;
        }
        if (frameClock !== null && this.frameClockRunning) {
            this.frameElapsed += elapsed;
            this.gameState.frameClock = Math.max(0, frameClock - elapsed);
            if (this.gameState.frameClock === 0 && currentGameState.shooting) {
                this.gameState.frameClock = null;
                this.frameClockRunning = false;
                this.events.frameTimeUp();
                return;
            }
        }
        if (shotClock && currentGameState.shooting) {
            const before = shotClock.remaining;
            shotClock.remaining = Math.max(0, before - elapsed);
            if (shotClock.remaining === 0) {
                this.events.shotTimeUp();
                return;
            }
            // several at once after a pause of the page: only the last one
            const signal = SIGNALS.find(seconds => before > seconds && shotClock.remaining <= seconds);
            if (signal !== undefined) {
                this.events.shotTimeSignal(signal);
            }
        }
    }

    stop(): void {
        if (this.clockTimer !== null) {
            window.clearInterval(this.clockTimer);
            this.clockTimer = null;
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
}
