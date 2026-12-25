import { describe, expect, it } from 'vitest';
import { GameRecorder, RECORD_FORMAT, recordTrouble, snapshotOrder, tuningOf } from './gameRecord';
import { PHYSICS_VERSION } from '../physics/flatPhysics';
import { DEFAULT_TUNING, tunePhysics } from '../physics/realPhysics';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import type { FiredShot, GameSnapshot, RecordedGame, RecordStorage, ShotResult } from './gameRecord';
import type { TableShape } from '../table/tableShape';

const TABLE: TableShape = { width: 100, length: 200, boundary: [[5, 5, 0]], pockets: [[5, 5, 3]], cushionNose: 0.3, balls: { cue: 1, object: 1 } };

function setup(storage: RecordStorage = memoryStorage(), start = Date.UTC(2026, 11, 23, 10, 0, 0)) {
    const listeners = {
        position: [] as ((snapshot: GameSnapshot) => void)[],
        fired: [] as ((shot: FiredShot) => void)[],
        result: [] as ((result: ShotResult) => void)[],
        match: [] as (() => void)[],
    };
    const game: RecordedGame = {
        tableShape: () => TABLE,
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
        game: 'pool', rules: game, table: '9ft', reds: 15, raceTo: 1, names: ['Ann', 'Claude'],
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

    it('keeps the versions of the format and of the physics and the table, the versions also in the list (SNKR-195)', () => {
        const { recorder, position, fire } = setup();
        position(snapshot(0));
        fire(fired(0));

        const [info] = recorder.list();
        expect(info).toMatchObject({ format: RECORD_FORMAT, physics: PHYSICS_VERSION });
        expect(recorder.load(info.id)).toMatchObject({ format: RECORD_FORMAT, physics: PHYSICS_VERSION, tableShape: TABLE });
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

    it('keeps the physics of the table, again only when it changes (SNKR-190)', () => {
        const { recorder, position, fire } = setup();
        const play = () => {
            position(snapshot(0));
            fire(fired(0));
        };
        play();
        play();
        tunePhysics({ rollingResistance: 0.0075 });
        play();
        tunePhysics();

        const record = recorder.load(recorder.list()[0].id)!;
        expect(record.entries.map(({ tuning }) => tuning?.rollingResistance)).toEqual([DEFAULT_TUNING.rollingResistance, undefined, 0.0075]);
        expect(tuningOf(record, 2)).toEqual(DEFAULT_TUNING);
        expect(tuningOf(record, 3)).toEqual({ ...DEFAULT_TUNING, rollingResistance: 0.0075 });
        expect(tuningOf({ entries: [] }, 1)).toBeNull();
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
        const small = setup(memoryStorage(2000));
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

describe('a record of another version (SNKR-195)', () => {
    const [format, physics] = [RECORD_FORMAT, PHYSICS_VERSION].map(version => version.split('.').map(Number));
    const of = ([major, minor]: number[], [majorStep, minorStep]: [number, number]): string => `${major + majorStep}.${minor + minorStep}`;
    const trouble = (formatStep: [number, number], physicsStep: [number, number]) => recordTrouble({ format: of(format, formatStep), physics: of(physics, physicsStep) });

    it('is played with the same MAJOR and no newer MINOR, both of the format and of the physics', () => {
        expect(trouble([0, 0], [0, 0])).toBeNull();
        expect([trouble([0, 1], [0, 0]), trouble([0, 0], [0, 1]), trouble([1, 0], [0, 0]), trouble([0, 0], [1, 0])]).toEqual(['newer', 'newer', 'newer', 'newer']);
        expect([trouble([-1, 5], [0, 0]), trouble([0, 0], [-1, 5])]).toEqual(['older', 'older']);
        // an update helps against the newer one only
        expect(trouble([1, 0], [-1, 0])).toBe('newer');
    });

    it('is older when it says no version, as the records before the format 1.0', () => {
        expect(recordTrouble({})).toBe('older');
        expect(recordTrouble({ physics: 2 as unknown as string })).toBe('older');
        expect(recordTrouble({ format: 'x', physics: PHYSICS_VERSION })).toBe('older');
    });
});

describe('the order of the balls of a snapshot set up again', () => {
    const ball = (number?: number | null) => ({ x: 0, y: 0, potted: false, ...(number !== undefined ? { number } : {}) });

    it('the order of the record by the numbers, when the set holds the balls in another order', () => {
        // recorded: the cue ball, the 1, the 3, the 2; now the set holds the cue ball, the 1, the 2, the 3
        const recorded = [ball(null), ball(1), ball(3), ball(2)];

        expect(snapshotOrder([null, 1, 2, 3], recorded)).toEqual([0, 1, 3, 2]);
    });

    it('none in a record without the numbers, and in snooker (the balls have no numbers)', () => {
        expect(snapshotOrder([null, 2, 1], [ball(), ball(), ball()])).toBeNull();
        expect(snapshotOrder([null, null, null], [ball(null), ball(null), ball(null)])).toBeNull();
    });

    it('none when the numbers are not those of the game', () => {
        expect(snapshotOrder([null, 1, 2], [ball(null), ball(1), ball(7)])).toBeNull();
    });
});

describe('TableBallSet.reorder', () => {
    it('puts the balls in the order given and refuses an order without every ball once', () => {
        const balls = [0, 1, 2].map(i => TableBall.create(1, 'pool', Point.create(i, 0), i));
        const set = new TableBallSet(balls).reorder([2, 0, 1]);

        expect(set.map(each => each.getBallNumber())).toEqual([2, 0, 1]);
        expect(() => set.reorder([0, 0, 1])).toThrow();
    });
});
