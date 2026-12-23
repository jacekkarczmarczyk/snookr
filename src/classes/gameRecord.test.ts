import { describe, expect, it } from 'vitest';
import { GameRecorder, snapshotBallsInOrder } from './gameRecord';
import type { FiredShot, GameSnapshot, RecordedGame, RecordStorage, ShotResult } from './gameRecord';

function setup(storage: RecordStorage = memoryStorage(), start = Date.UTC(2026, 11, 23, 10, 0, 0)) {
    const listeners = {
        position: [] as ((snapshot: GameSnapshot) => void)[],
        fired: [] as ((shot: FiredShot) => void)[],
        result: [] as ((result: ShotResult) => void)[],
        match: [] as (() => void)[],
    };
    const game: RecordedGame = {
        onPosition: listener => listeners.position.push(listener),
        onShotFired: listener => listeners.fired.push(listener),
        onShotResult: listener => listeners.result.push(listener),
        onMatchStarted: listener => listeners.match.push(listener),
    };
    let clock = start;
    const recorder = new GameRecorder(game, storage, () => new Date(clock += 1000));
    return {
        recorder,
        storage,
        position: (snapshot: GameSnapshot) => listeners.position.forEach(listener => listener(snapshot)),
        fire: (shot: FiredShot) => listeners.fired.forEach(listener => listener(shot)),
        result: (result: ShotResult) => listeners.result.forEach(listener => listener(result)),
        newMatch: () => listeners.match.forEach(listener => listener()),
    };
}

function memoryStorage(limit = Infinity): RecordStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
        data,
        getItem: key => data.get(key) ?? null,
        setItem: (key, value) => {
            const size = [...data].reduce((sum, [k, v]) => sum + (k === key ? 0 : v.length), 0) + value.length;
            if (size > limit) {
                throw new Error('QuotaExceededError');
            }
            data.set(key, value);
        },
        removeItem: key => data.delete(key),
    };
}

function snapshot(player: number, x = 50, game = '10ball'): GameSnapshot {
    return {
        version: 1, game: 'pool', rules: game, table: '9ft', reds: 15, raceTo: 1, names: ['Ann', 'Claude'],
        seats: [{ kind: 'human' }, { kind: 'claude', level: 'club' }] as GameSnapshot['seats'], frames: [0, 0], breaker: 0,
        score: [0, 0], breakScore: [0, 0], state: { player }, inHand: false,
        balls: [{ x, y: 160, potted: false }, { x: 50, y: 40, potted: false }], extended: [false, false], frameElapsed: 0,
    };
}

const fired = (player: number): FiredShot => ({ player, cueBall: { x: 50, y: 160 }, speed: { x: 0, y: -2 }, forward: 0, side: 0, call: { ball: 1, pocket: 0 } });
const result: ShotResult = { potted: [1], firstTouched: 1, points: [1, 0], message: null, winner: null };

describe('GameRecorder', () => {
    it('records before every shot the game, what was said, the shot with what the API asked for, and the result', () => {
        const { recorder, position, fire, result: done } = setup();
        position(snapshot(0));
        recorder.said({ player: 0, kind: 'plan', text: '1 to the corner', plan: [{ ball: 1, pocket: 0 }] });
        recorder.apiShotFired({ asked: { aimAt: { x: 50, y: 42 }, power: 8, spin: { forward: 0, side: 0 } }, executed: { aimAt: { x: 50.1, y: 42 }, power: 8.2, spin: { forward: 0.1, side: 0 } } });
        fire(fired(0));
        done(result);
        position(snapshot(0, 55));

        const [info] = recorder.list();
        expect(info).toMatchObject({ game: 'pool', rules: '10ball', names: ['Ann', 'Claude'], shots: 1 });
        const record = recorder.load(info.id)!;
        expect(record.entries).toHaveLength(2);
        expect(record.entries[0]).toMatchObject({
            n: 1,
            before: { state: { player: 0 }, balls: [{ x: 50 }, { x: 50 }] },
            said: [{ player: 0, kind: 'plan', text: '1 to the corner' }],
            shot: { player: 0, call: { ball: 1, pocket: 0 }, asked: { power: 8 }, executed: { power: 8.2 } },
            result: { potted: [1], points: [1, 0] },
        });
        expect(record.entries[1]).toMatchObject({ n: 2, before: { balls: [{ x: 55 }, { x: 50 }] } });
        expect(record.entries[1].shot).toBeUndefined();
    });

    it('keeps a shot of a human without asked and executed; a change of the position before a shot replaces it', () => {
        const { recorder, position, fire } = setup();
        position(snapshot(1));
        // e.g. a question answered or a shot taken back: still the same shot to play
        position(snapshot(1, 60));
        fire(fired(1));

        const record = recorder.load(recorder.list()[0].id)!;
        expect(record.entries).toHaveLength(1);
        expect(record.entries[0].before.balls[0].x).toBe(60);
        expect(record.entries[0].shot).not.toHaveProperty('asked');
    });

    it('outlives a reload of the page: a new recorder on the same storage reads the records', () => {
        const storage = memoryStorage();
        const first = setup(storage);
        first.position(snapshot(0));
        first.fire(fired(0));
        const id = first.recorder.list()[0].id;

        const again = setup(storage);
        expect(again.recorder.list().map(each => each.id)).toEqual([id]);
        expect(again.recorder.load(id)?.entries[0].shot?.player).toBe(0);
    });

    it('starts a new record with a new match or another game; a page only opened (no shot) is not kept', () => {
        const { recorder, position, fire, newMatch } = setup();
        position(snapshot(0));
        fire(fired(0));
        newMatch();
        position(snapshot(0));
        newMatch();
        position(snapshot(0));
        fire(fired(0));
        position(snapshot(0, 50, '9ball'));
        fire(fired(0));

        expect(recorder.list().map(each => each.rules)).toEqual(['10ball', '10ball', '9ball']);
        expect(new Set(recorder.list().map(each => each.id)).size).toBe(3);
    });

    it('keeps the last 20 games, and drops the oldest when the storage is full', () => {
        const { recorder, position, fire, newMatch } = setup();
        for (let game = 0; game < 23; game++) {
            newMatch();
            position(snapshot(0, game));
            fire(fired(0));
        }
        const list = recorder.list();
        expect(list).toHaveLength(20);
        expect(recorder.load(list[0].id)?.entries[0].before.balls[0].x).toBe(3);

        // room for about two records
        const small = setup(memoryStorage(1500));
        for (let game = 0; game < 5; game++) {
            small.newMatch();
            small.position(snapshot(0, game));
            small.fire(fired(0));
        }
        const kept = small.recorder.list();
        expect(kept.length).toBeGreaterThan(0);
        expect(kept.length).toBeLessThan(5);
        expect(small.recorder.load(kept.at(-1)!.id)?.entries[0].before.balls[0].x).toBe(4);
    });
});

describe('the balls of a snapshot set up again', () => {
    const ball = (x: number, number?: number | null) => ({ x, y: 0, potted: false, ...(number !== undefined ? { number } : {}) });

    it('by the number, when the order of the balls in the set is not the one recorded', () => {
        // recorded: the cue ball, the 1, the 3, the 2; now the set holds the cue ball, the 1, the 2, the 3
        const recorded = [ball(10, null), ball(11, 1), ball(13, 3), ball(12, 2)];

        expect(snapshotBallsInOrder([null, 1, 2, 3], recorded).map(each => each.x)).toEqual([10, 11, 12, 13]);
    });

    it('by the index in a record without the numbers, and in snooker (the balls have no numbers)', () => {
        const old = [ball(10), ball(11), ball(12)];
        const snooker = [ball(10, null), ball(11, null), ball(12, null)];

        expect(snapshotBallsInOrder([null, 2, 1], old)).toBe(old);
        expect(snapshotBallsInOrder([null, null, null], snooker)).toBe(snooker);
    });

    it('by the index when the numbers are not those of the game', () => {
        const other = [ball(10, null), ball(11, 1), ball(12, 7)];

        expect(snapshotBallsInOrder([null, 1, 2], other)).toBe(other);
    });
});
