import type { Point } from '../math/Point';
import { REPLAY_COMMENTARIES } from '../match/gameState';
import type { ReplayState } from '../match/gameState';
import type { PlayerApiHost } from '../match/PlayerApiHost';
import type { FrameState } from '../rules';
import { tuningOf } from '../match/gameRecord';
import type { GameRecord, GameRecorder, GameSnapshot, RecordInfo } from '../match/gameRecord';
import { loadStepsPerSecond } from '../physics/physicsClock';
import { DEFAULT_TUNING, getPhysicsTuning, tunePhysics } from '../physics/realPhysics';
import { firstPosition, readReplayFile, RecordReplay } from '../replay/recordReplay';
import type { ReplayHost, ReplayOptions, ReplayRecord } from '../replay/recordReplay';
import { scriptShot } from '../replay/matchScript';
import type { ScriptShot } from '../replay/matchScript';
import type { ApiResult, ApiSay, ApiState, XY } from '../api/types';
import { fail, isXY, xy } from './apiData';

const EPSILON = 1e-9;

/** How long a replay waits for the game of the record to be loaded (ms) */
const REPLAY_OPEN_TIME = 15000;

/** A record (a GameRecord, or a match of the series { record }), or the id of a record kept here */
export interface RecordSource {
    id?: string;
    record?: unknown;
}

export type ReplayAction = 'pause' | 'resume' | 'toggle' | 'stop' | 'status';

/** A position for a test, see RecordsApi.setUp */
export interface SetUp {
    balls: { id?: number; number?: number; x: number; y: number }[];
    player: number;
    state?: Record<string, unknown>;
}

/** What the records need of the API of the players */
interface RecordsApiHost {
    say: (say: ApiSay, player?: number) => void;
    getState: () => ApiState;
    ghostOf: (aimAt: XY) => Point | null;
    /** The game of the record is open, its replay has begun (or has not: an error) */
    opened: () => void;
}

/**
 * The recorded matches (SNKR-61): their list, their replays, a position set up from a record or for a test. Tools of
 * the page and of the tests, not for playing.
 */
export class RecordsApi {
    /** The record played again now */
    private replaying: RecordReplay | null = null;
    /** The game of a record is being opened: it is no match, its turns are nobody's (SNKR-185) */
    private openingReplay = false;
    /** Puts the game back on its own table after the replay, see useTable */
    private leaveTable: (() => void) | null = null;
    private gameOpener: ((position: GameSnapshot) => Promise<void>) | null = null;

    constructor(private readonly host: PlayerApiHost, private readonly recorder: GameRecorder | null, private readonly api: RecordsApiHost) {
    }

    isOpening(): boolean {
        return this.openingReplay;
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
    setUp(setup: SetUp): ApiResult<{ state: ApiState }> {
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
        return error ? fail(error) : { ok: true, state: this.api.getState() };
    }

    /** Sets the game up as it was before the shot n of a record (SNKR-61; not for playing) */
    restoreRecord(id: string, n: number): ApiResult<{ state: ApiState }> {
        const entry = this.recorder?.load(String(id))?.entries.find(each => each.n === n);
        if (!entry) {
            return fail(`no shot ${n} in the record ${String(id)}: see records`);
        }
        // restore gives null when it set the game up
        const error = this.host.restore ? this.host.restore(entry.before) : 'the game cannot be set up here';
        return error ? fail(error) : { ok: true, state: this.api.getState() };
    }

    /**
     * Plays a record again (SNKR-61; not for playing): the record (a GameRecord, or a match of the series { record })
     * or the id of a record kept here, in the game open with the game, the rules, the table and the reds of the record.
     * The first position is set up at once; nobody plays and nothing is recorded until the replay ends.
     */
    replay(source: RecordSource, options: ReplayOptions = {}): ApiResult<{ replay: ReplayState }> {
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
        this.leaveTable?.();
        this.leaveTable = null;
        const error = restore.call(this.host, firstPosition(record));
        if (error) {
            return fail(error);
        }
        this.leaveTable = this.host.useTable(record.tableShape!);
        const gameState = this.host.getGameState();
        const replay = new RecordReplay({ ...this.replayHost(), restore: snapshot => restore.call(this.host, snapshot) }, this.api.say, record, options);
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
                this.leaveTable?.();
                this.leaveTable = null;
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
    async openReplay(source: RecordSource, options: ReplayOptions = {}): Promise<ApiResult<{ replay: ReplayState }>> {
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
            this.api.opened();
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
                shots.push(scriptShot(game, this.api.getState(), entry, entries[index + 1], pace));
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

    private replaySource(source: RecordSource): ReplayRecord | string {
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
    replayControl(action: ReplayAction): ApiResult<{ replay: ReplayState | null }> {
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

    /** The game for the replay: the methods of the host bound to it */
    private replayHost(): Omit<ReplayHost, 'restore'> {
        const { host } = this;
        return {
            findGame: () => host.findGame(),
            getGameState: () => host.getGameState(),
            placeCueBall: position => host.placeCueBall(position),
            setCall: call => host.setCall(call),
            showAim: (target, pull) => host.showAim(target, pull, target && this.api.ghostOf(xy(target))),
            shotFired: data => host.shotFired(data),
        };
    }
}
