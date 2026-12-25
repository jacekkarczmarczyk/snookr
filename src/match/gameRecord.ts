import type { FrameState } from '../rules';
import type { Seat } from '../players/seats';
import { PHYSICS_VERSION } from '../physics/flatPhysics';
import { getPhysicsTuning, isSameTuning } from '../physics/realPhysics';
import type { PhysicsTuning } from '../physics/realPhysics';
import type { TableShape } from '../table/tableShape';

/**
 * The version of the format of the records, MAJOR.MINOR (SNKR-195); RECORD.md describes the format and says when the
 * version changes.
 */
export const RECORD_FORMAT = '1.0';

/** Why a record cannot be played again: made by an older game, with another format or physics, or by a newer one */
export type RecordTrouble = 'older' | 'newer';

/** Can this game play a record of the version: the same MAJOR, the MINOR not newer; without a version it is older */
function versionTrouble(version: unknown, own: string): RecordTrouble | null {
    const [major, minor] = typeof version === 'string' && /^\d+\.\d+$/.test(version) ? version.split('.').map(Number) : [0, 0];
    const [ownMajor, ownMinor] = own.split('.').map(Number);
    if (major === ownMajor) {
        return minor > ownMinor ? 'newer' : null;
    }
    return major > ownMajor ? 'newer' : 'older';
}

/** Why the record cannot be played again by this game; null: it can */
export function recordTrouble({ format, physics }: Pick<GameRecord, 'format' | 'physics'>): RecordTrouble | null {
    const troubles = [versionTrouble(format, RECORD_FORMAT), versionTrouble(physics, PHYSICS_VERSION)];
    return troubles.includes('newer') ? 'newer' : troubles.includes('older') ? 'older' : null;
}

/** A ball at rest; the id is its index in the ball set (as in the API of the players) */
export interface SnapshotBall {
    x: number;
    y: number;
    potted: boolean;
    /** The number on the ball (pool); left out in the records made before the numbers were kept */
    number?: number | null;
}

/** Where a ball at rest is */
export type BallPlace = Pick<SnapshotBall, 'x' | 'y' | 'potted'>;

/**
 * The order of the balls of the snapshot in the ball set of the game: for each ball of the snapshot the index of the
 * ball of the game with its number. The order of the pool balls in the set is that of the first rack, drawn on every
 * load of the page, and the physics goes through the balls in that order: the set put in the order of the snapshot
 * plays the shots of the record exactly, with the same ids. Null when the snapshot cannot say it (snooker, a record
 * made before the numbers were kept): the balls stay as they are, set up by the index.
 */
export function snapshotOrder(numbers: readonly (number | null)[], balls: readonly SnapshotBall[]): number[] | null {
    const indexOf = new Map(numbers.map((number, index) => [number, index]));
    const usable = balls.every(ball => ball.number !== undefined)
        && new Set(balls.map(ball => ball.number)).size === balls.length
        && indexOf.size === numbers.length
        && numbers.length === balls.length
        && balls.every(ball => indexOf.has(ball.number ?? null));
    return usable ? balls.map(ball => indexOf.get(ball.number ?? null) as number) : null;
}

/**
 * The game at the moment a shot may be played: everything that is needed to set it up again (SNKR-61).
 */
export interface GameSnapshot {
    /** The match: a snapshot is set up only in the same game, rules, table and reds */
    game: string;
    rules: string;
    table: string;
    reds: number;
    raceTo: number;
    names: [string, string];
    seats: [Seat, Seat];
    frames: [number, number];
    /** Who broke the frame */
    breaker: number;
    score: [number, number];
    breakScore: [number, number];
    /** The state of the rules (plain data) */
    state: FrameState;
    /** The player has the cue ball in hand */
    inHand: boolean;
    balls: SnapshotBall[];
    /** The players took the extension of the shot clock in the frame */
    extended: [boolean, boolean];
    /** Seconds of the frame played on the frame clock */
    frameElapsed: number;
}

/** The shot as it was fired: what replays it exactly */
export interface FiredShot {
    player: number;
    /** The cue ball when it was struck (in hand it may have been moved) */
    cueBall: { x: number; y: number };
    /** The speed given to the cue ball (units of the physics) */
    speed: { x: number; y: number };
    /** The spin, −1 … 1 */
    forward: number;
    side: number;
    /** The declaration: balls as ids */
    call: { ball?: number; pocket?: number; rails?: number[]; safety?: boolean; pushOut?: boolean } | null;
    /** What a player of the API asked for and what its level made of it (Claude) */
    asked?: { aimAt: { x: number; y: number }; power: number; spin: { forward: number; side: number } };
    executed?: { aimAt: { x: number; y: number }; power: number; spin: { forward: number; side: number } };
}

/** How the shot ended */
export interface ShotResult {
    potted: number[];
    firstTouched: number | null;
    points: [number, number];
    /** The kind of the message of the rules (a foul, a push out, ...) */
    message: string | null;
    winner: number | null;
}

/** What a player said during the turn (the plan, the debug lines, a comment) */
export interface SaidLine {
    player: number | null;
    kind: string;
    text: string;
    /** The plan drawn on the table, as the player gave it */
    plan?: unknown;
    /** The commentary: the ids of its commentators (SNKR-172) */
    by?: string[];
}

/** One shot of the record: the game before it, what was said, the shot, the result */
export interface RecordEntry {
    n: number;
    before: GameSnapshot;
    said?: SaidLine[];
    shot?: FiredShot;
    result?: ShotResult;
    /** The physics of the table (SNKR-190) from this shot on; left out: as in the shot before */
    tuning?: PhysicsTuning;
}

/** A recorded match: RECORD.md describes the format, a change here is a change of the format (RECORD_FORMAT) */
export interface GameRecord {
    /** The version of the format, and of the physics the match was played with; left out in the records before 1.0 */
    format?: string;
    physics?: string;
    id: string;
    /** ISO time of the start */
    started: string;
    game: string;
    rules: string;
    names: [string, string];
    /** The table of the match; left out in the records before the format 1.0 */
    tableShape?: TableShape;
    entries: RecordEntry[];
}

/** The physics of the table in the shot n; null: a record made before it was kept (DEFAULT_TUNING then) */
export function tuningOf({ entries }: Pick<GameRecord, 'entries'>, n: number): PhysicsTuning | null {
    return entries.filter(entry => entry.n <= n && entry.tuning).at(-1)?.tuning ?? null;
}

/** What a list shows of a record; the versions tell whether it can be played again (recordTrouble) */
export interface RecordInfo extends Pick<GameRecord, 'format' | 'physics'> {
    id: string;
    started: string;
    game: string;
    rules: string;
    names: [string, string];
    shots: number;
    /** The frames won, as far as the record goes */
    frames: [number, number];
}

export function recordInfo({ format, physics, id, started, game, rules, names, entries }: GameRecord): RecordInfo {
    const shots = entries.filter(({ shot }) => shot);
    const last = shots.at(-1);
    const [first, second] = last?.before.frames ?? [0, 0];
    const winner = last?.result?.winner ?? null;
    return { format, physics, id, started, game, rules, names, shots: shots.length, frames: [first + (winner === 0 ? 1 : 0), second + (winner === 1 ? 1 : 0)] };
}

/** The game the recorder listens to (GameController) */
export interface RecordedGame {
    tableShape(): TableShape;
    onPosition(listener: (snapshot: GameSnapshot) => void): void;
    onShotFired(listener: (shot: FiredShot) => void): void;
    onShotResult(listener: (result: ShotResult) => void): void;
    onMatchStarted(listener: () => void): void;
}

/** What the recorder needs of the storage (localStorage) */
export interface RecordStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

const INDEX_KEY = 'snookr.records';
const RECORD_KEY = 'snookr.record.';
/** The records kept: the oldest go */
const KEEP = 20;

/**
 * Records the games (SNKR-61): before every shot the snapshot of the game, what the players said, the shot (with what
 * a player of the API asked for and what its level made of it) and its result; kept in the storage of the browser
 * (the last 20 games), so that they outlive a reload. The snapshots are what a replay will set up later.
 */
export class GameRecorder {
    private current: GameRecord | null = null;
    /** The shot a player of the API is about to fire: asked and executed, joined to the fired shot */
    private apiShot: Pick<FiredShot, 'asked' | 'executed'> | null = null;
    /** Nothing is recorded meanwhile (a record played again, SNKR-61); the record of the game goes on afterwards */
    paused = false;
    private readonly savedListeners: ((record: GameRecord) => void)[] = [];

    constructor(private readonly game: RecordedGame, private readonly storage: RecordStorage, private readonly now: () => Date = () => new Date()) {
        game.onMatchStarted(() => this.current = null);
        game.onPosition(snapshot => !this.paused && this.position(snapshot));
        game.onShotFired(shot => !this.paused && this.shot(shot));
        game.onShotResult(result => !this.paused && this.result(result));
    }

    list(): RecordInfo[] {
        return this.index().map(id => this.load(id)).filter((record): record is GameRecord => record !== null).map(recordInfo);
    }

    /** Tells the record of the match after every change of it (SNKR-184) */
    onSaved(listener: (record: GameRecord) => void): void {
        this.savedListeners.push(listener);
    }

    /** A player said something (the plan, a debug line, a comment): kept with the shot being prepared */
    said(line: SaidLine): void {
        const last = this.current?.entries.at(-1);
        if (this.current && last && !this.paused) {
            // said after the shot was fired (e.g. a comment on it): with that shot
            (last.said ??= []).push(line);
            this.save(this.current);
        }
    }

    /** A player of the API fires: what it asked for and what its level made of it */
    apiShotFired(shot: Pick<FiredShot, 'asked' | 'executed'>): void {
        this.apiShot = shot;
    }

    load(id: string): GameRecord | null {
        try {
            const text = this.storage.getItem(RECORD_KEY + id);
            return text ? JSON.parse(text) as GameRecord : null;
        } catch {
            return null;
        }
    }

    private position(snapshot: GameSnapshot): void {
        if (!this.current || this.current.game !== snapshot.game || this.current.rules !== snapshot.rules) {
            const started = this.now();
            this.current = {
                format: RECORD_FORMAT,
                physics: PHYSICS_VERSION,
                id: started.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-'),
                started: started.toISOString(),
                game: snapshot.game,
                rules: snapshot.rules,
                names: snapshot.names,
                tableShape: this.game.tableShape(),
                entries: [],
            };
            // two records in the same second
            while (this.index().includes(this.current.id)) {
                this.current.id += 'b';
            }
        }
        const last = this.current.entries.at(-1);
        if (last && !last.shot) {
            // the position changed without a shot (a question answered, a shot taken back): what was said stays
            last.before = snapshot;
        } else {
            this.current.entries.push({ n: this.current.entries.length + 1, before: snapshot });
        }
        this.save(this.current);
    }

    private shot(shot: FiredShot): void {
        const last = this.current?.entries.at(-1);
        const fromApi = this.apiShot;
        this.apiShot = null;
        if (this.current && last && !last.shot) {
            last.shot = { ...shot, ...fromApi };
            const [before, tuning] = [tuningOf(this.current, last.n), getPhysicsTuning()];
            if (!before || !isSameTuning(before, tuning)) {
                last.tuning = { ...tuning };
            }
            this.save(this.current);
        }
    }

    private result(result: ShotResult): void {
        const last = this.current?.entries.at(-1);
        if (this.current && last?.shot && !last.result) {
            last.result = result;
            this.save(this.current);
        }
    }

    private index(): string[] {
        try {
            const list: unknown = JSON.parse(this.storage.getItem(INDEX_KEY) ?? '[]');
            return Array.isArray(list) ? list.filter((each): each is string => typeof each === 'string') : [];
        } catch {
            return [];
        }
    }

    private save(record: GameRecord): void {
        // a page only opened (no shot yet) is not a game to keep
        if (!record.entries.some(entry => entry.shot)) {
            return;
        }
        this.savedListeners.forEach(listener => listener(record));
        const index = [...this.index().filter(id => id !== record.id), record.id];
        for (;;) {
            // the oldest records go, beyond KEEP or when the storage is full
            while (index.length > KEEP) {
                this.storage.removeItem(RECORD_KEY + index.shift());
            }
            try {
                this.storage.setItem(RECORD_KEY + record.id, JSON.stringify(record));
                this.storage.setItem(INDEX_KEY, JSON.stringify(index));
                return;
            } catch {
                if (index.length <= 1) {
                    return;
                }
                this.storage.removeItem(RECORD_KEY + index.shift());
            }
        }
    }
}
