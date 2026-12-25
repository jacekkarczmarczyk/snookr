import { markRaw, reactive } from 'vue';
import { Point } from '../math/Point';
import { Vector } from '../math/Vector';
import { recordTrouble, tuningOf } from '../match/gameRecord';
import type { GameRecord, RecordEntry } from '../match/gameRecord';
import type { ReplayCommentary, ReplayState } from '../match/gameState';
import { DEFAULT_TUNING, tunePhysics } from '../physics/realPhysics';
import { withoutTags } from '../commentary/commentaryDrawing';
import type { PlayerApiHost } from '../match/PlayerApiHost';
import { HUMAN } from '../players/seats';
import { isTableShape } from '../table/tableShape';
import { texts } from '../texts/i18n';
import type { ApiPlanStep, ApiSay } from '../api/types';

/**
 * A sentence of the commentary written for the replay, said at its moment of the shot n: before (the player aims, the
 * shot waits for the words), strike, contact (the cue ball first moves another ball), pot (the ball number `ball`
 * drops), time (t seconds after the strike), rest (the balls stopped, the next shot waits for the words).
 */
export interface ReplayCue {
    n: number;
    at: 'before' | 'strike' | 'contact' | 'pot' | 'time' | 'rest';
    ball?: number;
    t?: number;
    text: string;
}

/** The commentary written for the replay, and the ids of its commentators (left out: not known) */
export interface CommentaryOfReplay {
    cues: ReplayCue[];
    by?: string[];
}

/** A record with the commentary for its replay */
export interface ReplayRecord extends GameRecord {
    replayCommentary?: CommentaryOfReplay;
}

export interface ReplayOptions {
    /** The shots from … to (n of the record) */
    from?: number;
    to?: number;
    /** How long the aim is shown before the shot (ms) */
    pause?: number;
    /** The plans the players said are drawn */
    plan?: boolean;
    /** Left out: the commentary for the replay when the record has it, otherwise the live one */
    commentary?: ReplayCommentary;
    /** How long a sentence is said, per letter (ms) */
    msPerLetter?: number;
    /** Begins paused at the first shot */
    paused?: boolean;
}

/** The time of the page; other in the tests */
export interface ReplayClock {
    sleep(ms: number): Promise<void>;
    /** The next frame of the page */
    frame(): Promise<void>;
    /** ms */
    now(): number;
}

export const PAGE_CLOCK: ReplayClock = {
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    frame: () => new Promise(resolve => requestAnimationFrame(() => resolve())),
    now: () => performance.now(),
};

/** What the replay needs of the game (GameController) */
export type ReplayHost = Pick<PlayerApiHost, 'findGame' | 'getGameState' | 'placeCueBall' | 'setCall' | 'showAim' | 'shotFired'> & Required<Pick<PlayerApiHost, 'restore'>>;

/** Says a line for the player (the plan) or the commentator (player left out) */
export type ReplaySay = (say: ApiSay, player?: number) => void;

/**
 * The record in a file: a record of the game (GameRecord), or a match of the series played without the page
 * ({ record, replayCommentary? }); a string when it is neither, or a record this game cannot play (SNKR-195).
 */
export function readReplayFile(data: unknown): ReplayRecord | string {
    const outer = data as { record?: unknown; replayCommentary?: unknown } | null;
    const record = (outer && typeof outer === 'object' && 'record' in outer ? outer.record : outer) as ReplayRecord | null;
    if (!record || typeof record !== 'object' || !Array.isArray(record.entries) || typeof record.game !== 'string') {
        return 'not a record of a game (no entries)';
    }
    const trouble = recordTrouble(record);
    if (trouble) {
        return texts().ui.replay.troubles[trouble];
    }
    if (!isTableShape(record.tableShape)) {
        return 'the record has no table';
    }
    if (!record.entries.some(entry => entry?.shot && entry.before)) {
        return 'the record has no shot';
    }
    const { cues, by } = (outer as { replayCommentary?: { cues?: unknown; by?: unknown } }).replayCommentary ?? {};
    return !record.replayCommentary && Array.isArray(cues)
        ? { ...record, replayCommentary: { cues: cues as ReplayCue[], ...(Array.isArray(by) ? { by: by as string[] } : {}) } }
        : record;
}

/** The position before the first shot of the record: the game to open for the replay */
export function firstPosition(record: GameRecord): RecordEntry['before'] {
    return record.entries.find(entry => entry.shot)!.before;
}

/**
 * Plays a recorded match again in the page (SNKR-61): before every shot the table as recorded (restore), the plan the
 * player said, the aim, then the very shot fired (the speed and the spin as they were), the balls rolling as in the
 * game. Paused, it stops before the next shot (the balls roll to the end, the commentator ends the sentence and says
 * no more) and goes on from there. The game has to be open with the game, the rules, the table and the reds of the
 * record.
 */
export class RecordReplay {
    readonly state: ReplayState;
    private stopped = false;
    private readonly cues: ReplayCue[];
    private readonly entries: RecordEntry[];

    constructor(
        private readonly host: ReplayHost,
        private readonly say: ReplaySay,
        private readonly record: ReplayRecord,
        private readonly options: ReplayOptions = {},
        private readonly clock: ReplayClock = PAGE_CLOCK,
    ) {
        const commentary = options.commentary ?? (record.replayCommentary?.cues.length ? 'replay' : 'live');
        this.cues = commentary === 'replay' ? record.replayCommentary?.cues ?? [] : [];
        this.entries = record.entries.filter(entry => entry.shot && entry.n >= (options.from ?? 1) && entry.n <= (options.to ?? Infinity));
        // reactive: the page shows it (GameState.replay)
        this.state = reactive({
            shot: this.entries[0]?.n ?? 0,
            shots: record.entries.filter(entry => entry.shot).length,
            paused: options.paused ?? false,
            commentary,
            // the old records do not say it
            seats: this.entries[0]?.before.seats ?? [HUMAN, HUMAN],
        });
    }

    get done(): boolean {
        return this.stopped;
    }

    pause(): void {
        this.state.paused = true;
    }

    resume(): void {
        this.state.paused = false;
    }

    toggle(): void {
        this.state.paused = !this.state.paused;
    }

    stop(): void {
        this.stopped = true;
        this.host.showAim(null);
    }

    /** Plays the shots one after another; the error that stopped it, null at the end or when stopped */
    async play(): Promise<string | null> {
        try {
            // at once: the replay may wait long before the first shot (SNKR-204)
            if (this.entries.length) {
                this.showPlayers(this.entries[0]);
            }
            for (const entry of this.entries) {
                await this.unpaused();
                if (this.stopped) {
                    return null;
                }
                const error = await this.playShot(entry);
                if (error) {
                    return error;
                }
            }
            return null;
        } finally {
            this.stopped = true;
        }
    }

    private showPlayers({ before }: RecordEntry): void {
        const gameState = this.host.getGameState();
        gameState.players[0].name = before.names[0];
        gameState.players[1].name = before.names[1];
        gameState.raceTo = before.raceTo;
    }

    private async playShot(entry: RecordEntry): Promise<string | null> {
        const { host, options } = this;
        const shot = entry.shot!;
        const pause = options.pause ?? 1500;
        this.state.shot = entry.n;
        const gameState = host.getGameState();
        this.showPlayers(entry);
        // the table as it was; the one of the player comes back after the replay (PhysicsPanel)
        tunePhysics(tuningOf(this.record, entry.n) ?? DEFAULT_TUNING);
        const error = host.restore(entry.before);
        if (error) {
            return `shot ${entry.n}: ${error}`;
        }
        const game = host.findGame()!;
        const balls = game.getBallSet().map(ball => ball);
        // the ids of the record are the order of the set then: through the numbers to the order now
        const numbersNow = balls.map(ball => ball.getBallNumber());
        const idNow = (id: number): number => {
            const number = entry.before.balls[id]?.number;
            const now = number === undefined ? -1 : numbersNow.indexOf(number);
            return now >= 0 ? now : id;
        };
        if (options.plan ?? true) {
            for (const line of entry.said ?? []) {
                if (line.kind === 'plan' && line.player === shot.player) {
                    const plan = Array.isArray(line.plan) ? (line.plan as ApiPlanStep[]).map(step => ({ ...step, ball: idNow(step.ball), ...(step.via ? { via: step.via.map(idNow) } : {}) })) : undefined;
                    this.say({ kind: 'plan', text: line.text, ...(plan ? { plan } : {}) }, shot.player);
                }
            }
        }
        const struckAt = Point.create(shot.cueBall.x, shot.cueBall.y);
        if (!host.placeCueBall(struckAt)) {
            // the lines of the table may be others now: the cue ball was there all the same
            game.getCueBall().setPosition(struckAt);
        }
        if (shot.call?.safety) {
            host.setCall({ safety: true });
        } else if (shot.call?.pushOut) {
            host.setCall({ pushOut: true });
        } else if (shot.call && (shot.call.ball !== undefined || shot.call.pocket !== undefined)) {
            const ball = shot.call.ball === undefined ? undefined : balls[idNow(shot.call.ball)];
            host.setCall({ ...(ball ? { ball: markRaw(ball) } : {}), pocket: shot.call.pocket, rails: shot.call.rails });
        }
        // the spin is seen while the player aims (SNKR-136)
        gameState.spinPower.setPower(shot.forward, shot.side);
        if (shot.executed?.aimAt) {
            host.showAim(Point.create(shot.executed.aimAt.x, shot.executed.aimAt.y), 2);
        }
        const live = this.state.commentary === 'live' ? (entry.said ?? []).filter(line => line.kind === 'commentary').map(({ text, by = [] }) => ({ text, by })) : [];
        await Promise.all([this.clock.sleep(pause), this.speak([...live, ...this.cuesOf(entry.n, 'before')])]);
        // paused while the player aimed: the shot waits
        await this.unpaused();
        if (this.stopped) {
            return null;
        }
        host.showAim(null);
        // again: whatever a key pressed meanwhile did
        gameState.spinPower.setPower(shot.forward, shot.side);

        // the moments of the shot: the balls as they are each frame
        const potted = balls.map(ball => ball.isPotted());
        const waiting = this.cues.filter(cue => cue.n === entry.n && ['strike', 'contact', 'pot', 'time'].includes(cue.at));
        const due = (cue: ReplayCue): void => {
            waiting.splice(waiting.indexOf(cue), 1);
            this.commentary(cue.text);
        };
        let contact = false;
        host.shotFired({ speed: Vector.create(shot.speed.x, shot.speed.y) });
        const struck = this.clock.now();
        waiting.filter(cue => cue.at === 'strike').forEach(due);
        const cueBall = game.getCueBall();
        while (!this.stopped && gameState.currentGameState.playing) {
            await this.clock.frame();
            const t = (this.clock.now() - struck) / 1000;
            balls.forEach((ball, i) => {
                if (ball !== cueBall && !contact && (ball.getSpeed().getX() !== 0 || ball.getSpeed().getY() !== 0)) {
                    contact = true;
                    waiting.filter(cue => cue.at === 'contact').forEach(due);
                }
                if (ball.isPotted() && !potted[i]) {
                    potted[i] = true;
                    waiting.filter(cue => cue.at === 'pot' && cue.ball === ball.getBallNumber()).forEach(due);
                }
            });
            waiting.filter(cue => cue.at === 'time' && (cue.t ?? 0) <= t).forEach(due);
        }
        await this.clock.sleep(Math.min(pause, 800));
        await this.speak(this.cuesOf(entry.n, 'rest'));
        return null;
    }

    /** @param by whose words; not known in the old records */
    private commentary(text: string, by = this.record.replayCommentary?.by ?? []): void {
        this.say({ kind: 'commentary', text, by });
    }

    /** The words said one after another, done when the last is about said; while paused no more words */
    private async speak(lines: { text: string; by?: string[] }[]): Promise<void> {
        for (const { text, by } of lines) {
            await this.unpaused();
            if (this.stopped) {
                return;
            }
            this.commentary(text, by);
            await this.clock.sleep(withoutTags(text).length * (this.options.msPerLetter ?? 65));
        }
    }

    private cuesOf(n: number, at: ReplayCue['at']): ReplayCue[] {
        return this.cues.filter(cue => cue.n === n && cue.at === at);
    }

    /** Waits while paused (at once when not) */
    private async unpaused(): Promise<void> {
        while (this.state.paused && !this.stopped) {
            await this.clock.sleep(100);
        }
    }
}
