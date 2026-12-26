import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import { Point } from '../math/Point';
import { RECORD_FORMAT } from '../match/gameRecord';
import type { GameRecorder, GameSnapshot } from '../match/gameRecord';
import type { GameState } from '../match/gameState';
import type { HeldCueBall, PlanOnTable, ThoughtOnTable } from '../table/GameRenderer';
import { displaySettings } from '../match/displaySettings';
import { commentatorChoices } from '../commentary/commentatorSettings';
import { silenceCommentary, speakCommentary } from '../commentary/commentatorVoice';
import type { PenMark } from '../drawing';
import { PHYSICS_VERSION } from '../physics/flatPhysics';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { claudeAway, HUMAN } from '../players/seats';
import { SpinPower } from '../match/SpinPower';
import type { Vector } from '../math/Vector';
import { ShotRecorder } from '../rules';
import type { FrameState, Shot, ShotOutcome } from '../rules';
import { PlayerApi } from './PlayerApi';
import type { PlayerApiHost } from '../match/PlayerApiHost';
import { recordedTable, snookerGame } from '../table/testing';
import type { TableShape } from '../table/tableShape';
import type { ApiEventWithSeq } from '../api/types';

function setup() {
    const game = snookerGame();
    const gameState = reactive<GameState>({
        game: 'regular',
        players: [{ name: 'A', score: 0, breakValue: 0, framesWon: 0 }, { name: 'B', score: 0, breakValue: 0, framesWon: 0 }],
        seats: [HUMAN, HUMAN],
        spinPower: new SpinPower(),
        currentGameState: { playing: false, shooting: true, settingCueBall: true },
        notes: [[], []],
        currentPlayer: 0,
        raceTo: 4,
        reds: 15,
        table: '12',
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
        muted: true,
        claudeConnection: null,
        replay: null,
        claudeHeld: false,
        claudeListens: false,
        trial: null,
        training: null,
        canReplayShot: false,
        shotReplayPaused: false,
    }) as GameState;
    const frameState: FrameState = game.getRuleset().startFrame(0, game.getBallSet().map(ball => ball));
    const fired: Vector[] = [];
    const chosen: number[] = [];
    const plans: (PlanOnTable | null)[] = [];
    const pens: (readonly PenMark[])[] = [];
    /** How far the cue is pulled back from the cue ball when shown (ball radii); null: the aim hidden */
    const aims: (number | null)[] = [];
    /** Where the cue was shown aimed, in order */
    const targets: (Point | null)[] = [];
    /** The balls shown with the cue as they would go: those of the shots thought about */
    const tries: (ThoughtOnTable | undefined)[] = [];
    /** The ghost ball shown with the cue */
    const ghosts: (Point | null)[] = [];
    /** Where the cue ball in hand was shown; null: where it is */
    const held: (HeldCueBall | null)[] = [];
    const shotListeners: ((shot: Shot, outcome: ShotOutcome<FrameState>, player: number) => void)[] = [];
    const host: PlayerApiHost = {
        findGame: () => game,
        getGameState: () => gameState,
        getFrameState: () => frameState,
        placeCueBall: position => game.setCueBallPosition(position),
        setCall: call => gameState.call = call,
        showAim: (target, pull = 0, ghost = null, thought = undefined) => {
            tries.push(thought);
            ghosts.push(ghost);
            aims.push(target ? pull : null);
            targets.push(target);
        },
        showCueBall: ball => held.push(ball),
        showPlan: plan => plans.push(plan),
        showPen: marks => pens.push(marks),
        shotFired: ({ speed }) => fired.push(speed),
        choose: index => chosen.push(index),
        extendShotClock: () => undefined,
        gameCompleted: () => undefined,
        onShotCompleted: listener => shotListeners.push(listener),
        onFrameCompleted: () => undefined,
        snapshot: () => ({
            game: 'regular', rules: '', table: '12', reds: 15, raceTo: 4, names: ['A', 'B'], seats: [HUMAN, HUMAN],
            frames: [0, 0], breaker: 0, score: [3, 1], breakScore: [3, 0], state: frameState, inHand: true,
            balls: game.getBallSet().map(ball => ({ x: ball.getPosition().getX(), y: ball.getPosition().getY(), potted: ball.isPotted() })),
            extended: [false, false], frameElapsed: 0,
        }),
        restore: snapshot => {
            restored.push(snapshot);
            return null;
        },
        useTable: shape => {
            tables.push(shape);
            return () => void tables.push(null);
        },
    };
    const restored: GameSnapshot[] = [];
    /** The tables of the records the game was put on; null: back on its own */
    const tables: (TableShape | null)[] = [];
    const api = new PlayerApi(host);
    const events: ApiEventWithSeq[] = [];
    api.on(event => events.push(event));
    return { game, gameState, host, api, fired, chosen, events, shotListeners, plans, pens, aims, targets, tries, ghosts, held, restored, tables };
}

/** Pool balls in an order other than their numbers, as after a rack: the 8 (id 0), the cue ball, the 2, the 9 */
function setPoolBalls(game: ReturnType<typeof setup>['game']): void {
    const ball = (type: 'white' | 'pool', x: number, y: number, number: number) => new TableBall(1, type, Point.create(x, y), number);
    game.setBallSet(new TableBallSet([ball('pool', 50, 40, 8), ball('white', 50, 165, 0), ball('pool', 60, 40, 2), ball('pool', 40, 100, 9)]));
}

describe('the API of the player: Claude connected (SNKR-102)', () => {
    it('keeps who of Claude waits for the events; Claude not connected is away only in its seat', () => {
        const { api, gameState } = setup();
        gameState.seats = [HUMAN, { kind: 'claude', level: 'club' }];

        // no bridge said anything yet (the build, the tests): Claude counts as connected
        expect(claudeAway(gameState, 1)).toBe(false);

        api.setConnection({ players: [false, false], commentator: true });
        expect(gameState.claudeConnection).toEqual({ players: [false, false], commentator: true });
        expect(claudeAway(gameState, 1)).toBe(true);
        // a human is never away
        expect(claudeAway(gameState, 0)).toBe(false);

        api.setConnection({ players: [false, true], commentator: false });
        expect(claudeAway(gameState, 1)).toBe(false);
    });
});

describe('the API of the player: the match for the commentator (SNKR-213)', () => {
    it('names the rules of the game and tells how the match is set up', () => {
        const { api, gameState } = setup();
        gameState.breaks = 'winner';
        expect(api.describe()).toMatchObject({ ok: true, match: { rules: 'snooker', setup: 'snooker | 15 reds | table 12 ft | the first to win 4 frames | the winner of a frame breaks the next one' } });
    });
});

describe('the API of the player: a match begins and is left (SNKR-182)', () => {
    it('tells the turn also when the game is known only after the table is set, and that the match is left', async () => {
        const { events, gameState } = setup();
        gameState.game = null;
        await nextTick();
        expect(events).toEqual([]);

        gameState.game = 'regular';
        await nextTick();
        expect(events.map(({ type }) => type)).toEqual(['turn']);

        gameState.game = null;
        await nextTick();
        expect(events.map(({ type }) => type)).toEqual(['turn', 'matchLeft']);
    });
});

describe('the API of the player: the table is tried (SNKR-190)', () => {
    it('nobody is told a turn nor plays meanwhile; the turn is told again afterwards', async () => {
        const { api, events, gameState } = setup();
        gameState.currentPlayer = 1;
        await nextTick();
        gameState.trial = 'free';
        await nextTick();
        expect(api.getState().turn.phase).toBe('held');
        expect(await api.shoot({ aimAt: { x: 50, y: 50 }, power: 20, showFor: 0 })).toMatchObject({ ok: false });

        gameState.trial = null;
        await nextTick();
        expect(events.map(({ type }) => type)).toEqual(['turn', 'turn']);
    });

    it('shows a test shot for a second, feathers and strikes with the power as it is then; not when the trial ends before', async () => {
        vi.useFakeTimers();
        try {
            const { host, gameState, fired, aims, events } = setup();
            const api = new PlayerApi({ ...host, setUpTrial: () => gameState.trial = 'shown' });
            let power = 20;
            const shot = { balls: [], aimAt: { x: 50, y: 50 }, power: () => power, spin: { forward: 0.5, side: 0 } };

            const played = api.tryShot(shot);
            await vi.advanceTimersByTimeAsync(990);
            expect(aims).toEqual([0]);
            power = 40;
            await vi.advanceTimersByTimeAsync(1500);
            expect(Math.max(...aims.map(Number))).toBeGreaterThan(1);
            expect(fired).toHaveLength(0);
            await vi.advanceTimersByTimeAsync(2000);
            expect(await played).toBe(true);
            // of the strongest shot, 5
            expect(fired[0].getLength()).toBeCloseTo(2);
            expect(events.filter(({ type }) => type !== 'turn')).toEqual([]);

            const given = api.tryShot(shot);
            await vi.advanceTimersByTimeAsync(1500);
            gameState.trial = null;
            await vi.advanceTimersByTimeAsync(3000);
            expect(await given).toBe(false);
            expect(fired).toHaveLength(1);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('the API of the player: a position set up for a test', () => {
    const ids = (game: ReturnType<typeof setup>['game']) => {
        const cueId = game.getBallSet().map(ball => ball).indexOf(game.getCueBall());
        return { cueId, other: cueId === 0 ? 1 : 0 };
    };

    it('puts the balls given there and pots the others; the player plays from the position, the score stays', () => {
        const { api, game, restored } = setup();
        const { cueId, other } = ids(game);
        const result = api.setUp({ balls: [{ id: cueId, x: 40, y: 100 }, { id: other, x: 40, y: 60 }], player: 1 });

        expect(result).toMatchObject({ ok: true });
        expect(restored).toHaveLength(1);
        const [snapshot] = restored;
        expect(snapshot.balls[cueId]).toEqual({ x: 40, y: 100, potted: false });
        expect(snapshot.balls[other]).toEqual({ x: 40, y: 60, potted: false });
        expect(snapshot.balls.filter(ball => !ball.potted)).toHaveLength(2);
        expect(snapshot).toMatchObject({ state: { player: 1 }, inHand: false, score: [3, 1], breakScore: [0, 0] });
    });

    it('takes the cue ball as number 0, whatever its id', () => {
        const { api, game, restored } = setup();
        const { cueId } = ids(game);

        expect(api.setUp({ balls: [{ number: 0, x: 40, y: 100 }], player: 0 })).toMatchObject({ ok: true });
        expect(restored[0].balls[cueId]).toEqual({ x: 40, y: 100, potted: false });
    });

    it('changes the state of the rules when asked', () => {
        const { api, game, restored } = setup();
        const { cueId } = ids(game);
        api.setUp({ balls: [{ id: cueId, x: 40, y: 100 }], player: 0, state: { missCount: 2 } });

        expect(restored[0].state).toMatchObject({ player: 0, missCount: 2 });
    });

    it('refuses a set-up without the cue ball, with overlapping balls or a wrong player, and sets nothing up', () => {
        const { api, game, restored } = setup();
        const { cueId, other } = ids(game);

        expect(api.setUp({ balls: [{ id: other, x: 40, y: 60 }], player: 0 })).toMatchObject({ ok: false });
        expect(api.setUp({ balls: [{ id: cueId, x: 40, y: 60 }, { id: other, x: 40.5, y: 60 }], player: 0 })).toMatchObject({ ok: false, error: expect.stringContaining('overlap') });
        expect(api.setUp({ balls: [{ id: cueId, x: 40, y: 60 }], player: 2 })).toMatchObject({ ok: false });
        expect(restored).toHaveLength(0);
    });
});

describe('the API of the player: a record played again (SNKR-61)', () => {
    const VERSIONS = { format: RECORD_FORMAT, physics: PHYSICS_VERSION };

    it('sets the game up as before the shot asked for and says it did', () => {
        const { host, restored } = setup();
        const before = { balls: [], state: { player: 1 } } as unknown as GameSnapshot;
        const recorder = { list: () => [], load: (id: string) => (id === 'r1' ? { id, entries: [{ n: 3, before }] } : null) } as unknown as GameRecorder;
        const api = new PlayerApi(host, recorder);

        expect(api.restoreRecord('r1', 3)).toMatchObject({ ok: true });
        expect(restored).toEqual([before]);
        expect(api.restoreRecord('r1', 4)).toMatchObject({ ok: false, error: expect.stringContaining('no shot 4') });
    });

    it('plays a record again: the first position at once, nothing recorded and nobody playing until it ends', async () => {
        const { host, gameState, restored, tables } = setup();
        const before = { balls: [], names: ['A', 'B'], raceTo: 4, state: { player: 1 } } as unknown as GameSnapshot;
        const tableShape = recordedTable();
        const record = { ...VERSIONS, tableShape, id: 'r1', game: 'regular', rules: '', names: ['A', 'B'], entries: [{ n: 1, before, shot: { player: 0, cueBall: { x: 1, y: 1 }, speed: { x: 0, y: 1 }, forward: 0, side: 0, call: null } }] };
        const recorder = { list: () => [], load: () => null, paused: false } as unknown as GameRecorder;
        const api = new PlayerApi(host, recorder);

        const started = api.replay({ record });

        expect(started).toMatchObject({ ok: true, replay: { shot: 1, shots: 1, paused: false } });
        expect(restored).toEqual([before]);
        expect(gameState.replay).toMatchObject({ shot: 1 });
        // on the table of the record (SNKR-195)
        expect(tables).toEqual([tableShape]);
        expect(recorder.paused).toBe(true);
        expect(api.replayControl('pause')).toMatchObject({ ok: true, replay: { paused: true } });

        api.replayControl('stop');
        await vi.waitFor(() => expect(gameState.replay).toBeNull());
        expect(recorder.paused).toBe(false);
        expect(api.replayControl('status')).toEqual({ ok: true, replay: null });
        expect(tables).toEqual([tableShape, null]);
    });

    it('tells no turn while the game of the record is being opened: nobody comes to a match that is none (SNKR-185)', async () => {
        const { host, gameState } = setup();
        gameState.game = null;
        const before = { balls: [], names: ['A', 'B'], raceTo: 4, state: { player: 0 } } as unknown as GameSnapshot;
        const record = { ...VERSIONS, tableShape: recordedTable(), id: 'r1', game: 'regular', rules: '', names: ['A', 'B'], entries: [{ n: 1, before, shot: { player: 0, cueBall: { x: 1, y: 1 }, speed: { x: 0, y: 1 }, forward: 0, side: 0, call: null } }] };
        let loaded = false;
        const api = new PlayerApi({ ...host, restore: () => loaded ? null : 'no game is open' });
        api.setGameOpener(async () => {
            gameState.game = 'regular';
            await nextTick();
            setTimeout(() => loaded = true, 50);
        });
        const told: [string, boolean][] = [];
        api.on(({ type }) => told.push([type, gameState.replay !== null]));

        expect(await api.openReplay({ record }, { paused: true })).toMatchObject({ ok: true, replay: { paused: true } });
        await nextTick();

        expect(told).toEqual([['turn', true]]);
        api.replayControl('stop');
    });

    it('refuses what is not a record, and a record kept that is not there', () => {
        const { api } = setup();
        expect(api.replay({ record: { hello: 1 } })).toMatchObject({ ok: false, error: expect.stringContaining('not a record') });
        expect(api.replay({ id: 'nope' })).toMatchObject({ ok: false, error: expect.stringContaining('no record nope') });
    });
});

describe('the API of the player: the state', () => {
    it('gives the balls by their ids, the reds legal first at the start of a frame', () => {
        const { api } = setup();
        const state = api.getState();

        expect(state.balls.map(ball => [ball.id, ball.type, ball.legalFirst])).toEqual([
            [0, 'white', false], [1, 'red', true], [2, 'red', true], [3, 'yellow', false], [4, 'blue', false],
        ]);
        expect(state.balls[0]).toMatchObject({ x: 50, y: 165, radius: 1, potted: false, number: null });
        expect(state.turn).toMatchObject({ player: 0, phase: 'inHand', inHandZone: 'D', callOptions: null });
        expect(state.maxShotPower).toBe(5);
    });

    it('names the pockets as they are seen on the screen (the table x up, the table y to the right)', () => {
        const { api } = setup();
        const pockets = api.getState().table!.pockets;

        expect(pockets.map(pocket => `${pocket.along} ${pocket.across}`)).toEqual([
            'left bottom', 'left top', 'middle bottom', 'middle top', 'right bottom', 'right top',
        ]);
        expect(api.getState().table!.d).toEqual({ center: { x: 50, y: 160 }, radius: 10 });
    });
});

describe('the API of the player: the commands', () => {
    afterEach(() => void (displaySettings.thinking = 'ghosts'));

    it('shoots towards the point with the power and the spin', async () => {
        const { api, fired, gameState } = setup();
        const result = await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, spin: { forward: -0.5, side: 0.25 }, showFor: 0 });

        expect(result).toMatchObject({ ok: true, executed: { power: 50, spin: { forward: -0.5, side: 0.25 } } });
        expect(fired).toHaveLength(1);
        // up the table (the y gets smaller), half of maxShotPower 5
        expect(fired[0].getX()).toBeCloseTo(0, 9);
        expect(fired[0].getY()).toBeCloseTo(-2.5, 9);
        expect(gameState.spinPower.getForwardSpinPower()).toBe(-0.5);
        expect(gameState.spinPower.getSideSpinPower()).toBe(0.25);
    });

    it('feathers the cue before a shot that is shown: back and forth, a longer backswing for a stronger shot, then the strike', async () => {
        vi.useFakeTimers();
        try {
            const strokes = async (power: number) => {
                const { api, fired, aims } = setup();
                const shooting = api.shoot({ aimAt: { x: 50, y: 41 }, power, showFor: 100 });
                await vi.advanceTimersByTimeAsync(10000);
                expect(await shooting).toMatchObject({ ok: true });
                expect(fired).toHaveLength(1);
                const pulls = aims.filter((each): each is number => each !== null);
                // the cue goes back: the top points of the strokes
                const backs = pulls.filter((each, index) => index > 0 && index < pulls.length - 1 && each > pulls[index - 1] && each >= pulls[index + 1]);
                expect(aims.at(-1)).toBeNull();
                return { backs: backs.length, last: Math.max(...pulls.slice(-20)) };
            };
            const soft = await strokes(20);
            const strong = await strokes(100);

            expect(soft.backs).toBeGreaterThanOrEqual(3);
            expect(strong.last).toBeGreaterThan(soft.last);
        } finally {
            vi.useRealTimers();
        }
    });

    describe('the shot lets the commentator end the sentence (SNKR-175)', () => {
        const spoken: { onstart?: () => void; onend?: () => void }[] = [];
        beforeEach(() => {
            vi.useFakeTimers();
            spoken.length = 0;
            vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: (words: typeof spoken[number]) => void spoken.push(words), cancel: () => undefined });
            vi.stubGlobal('SpeechSynthesisUtterance', class {});
            speakCommentary('The six goes to the corner.', [{ language: 'en', voice: 'male', chosen: null }]);
            spoken[0].onstart?.();
        });
        afterEach(() => {
            silenceCommentary();
            vi.unstubAllGlobals();
            vi.useRealTimers();
        });
        /** The shot shown for 100 ms; what has happened after the time (ms) */
        const shootAnd = () => {
            const { api, fired, aims, gameState } = setup();
            const shooting = api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 100 });
            const after = async (ms: number) => {
                await vi.advanceTimersByTimeAsync(ms);
                return { listens: gameState.claudeListens, feathers: aims.some(pull => pull !== null && pull > 0), fired: fired.length };
            };
            return { gameState, shooting, after };
        };

        it('then feathers and strikes, also when other words wait', async () => {
            const { shooting, after } = shootAnd();
            expect(await after(3000)).toEqual({ listens: true, feathers: false, fired: 0 });
            speakCommentary('And then the seven.', [{ language: 'en', voice: 'male', chosen: null }]);
            spoken[0].onend?.();
            expect(await after(300)).toEqual({ listens: false, feathers: true, fired: 0 });
            expect(await after(5000)).toMatchObject({ listens: false, fired: 1 });
            expect(await shooting).toMatchObject({ ok: true });
        });

        it('a few seconds at most', async () => {
            const { shooting, after } = shootAnd();
            expect(await after(5900)).toEqual({ listens: true, feathers: false, fired: 0 });
            expect(await after(5000)).toMatchObject({ listens: false, fired: 1 });
            expect(await shooting).toMatchObject({ ok: true });
        });

        it('not when the turn is gone meanwhile, nor in a shot not shown', async () => {
            const { gameState, shooting, after } = shootAnd();
            await after(1000);
            gameState.claudeHeld = true;
            gameState.seats = [{ kind: 'claude', level: 'pro' }, HUMAN];
            expect(await after(200)).toEqual({ listens: false, feathers: false, fired: 0 });
            expect(await shooting).toMatchObject({ ok: false });

            const { api, fired } = setup();
            expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 })).toMatchObject({ ok: true });
            expect(fired).toHaveLength(1);
        });
    });

    it('tries the cue in other places before a hard shot, by the level; not before an easy one', async () => {
        vi.useFakeTimers();
        try {
            const tries = async (level: 'amateur' | 'pro', difficulty: number | undefined, seed: number) => {
                const { api, targets } = setup();
                api.setLevels([level, null], seed);
                const shooting = api.shoot({ aimAt: { x: 50, y: 41 }, power: 40, showFor: 100, difficulty });
                await vi.advanceTimersByTimeAsync(20000);
                expect(await shooting).toMatchObject({ ok: true });
                // the aims shown before the aim of the shot itself
                const first = targets.findIndex(each => each !== null && Math.abs(each.getX() - 50) < 1e-9 && Math.abs(each.getY() - 41) < 1e-9);
                return targets.slice(0, first).filter(each => each !== null);
            };
            const counts = async (level: 'amateur' | 'pro', difficulty: number | undefined) => {
                let sum = 0;
                for (let seed = 1; seed <= 12; seed++) {
                    sum += (await tries(level, difficulty, seed)).length;
                }
                return sum;
            };

            expect(await counts('amateur', undefined)).toBe(0);
            expect(await counts('amateur', 0)).toBe(0);
            const amateur = await counts('amateur', 1);
            expect(amateur).toBeGreaterThanOrEqual(30);
            expect(amateur).toBeGreaterThan(await counts('pro', 1));
            // a try is a little off the aim, never far
            (await tries('amateur', 1, 3)).forEach(each => {
                const off = Math.abs(Math.atan2(each.getX() - 50, 165 - each.getY()));
                expect(off * 180 / Math.PI).toBeLessThanOrEqual(4.0001);
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows with the cue what Claude thinks about: the balls on first, then its tries, until the shot (SNKR-140)', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, targets, tries, fired } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            await vi.advanceTimersByTimeAsync(300);
            // nothing tried yet: a ball on, not wherever the cue was left
            const reds = api.getState().balls.filter(ball => ball.legalFirst);
            expect(reds.some(red => targets.at(-1)?.getX() === red.x && targets.at(-1)?.getY() === red.y)).toBe(true);

            const seen = (x: number, y: number) => targets.some(each => each?.getX() === x && each.getY() === y);
            expect(api.simulate([{ aimAt: { x: 61, y: 45 }, power: 20 }], 1)).toMatchObject({ ok: true });
            await vi.advanceTimersByTimeAsync(4000);
            expect(seen(61, 45)).toBe(true);
            expect(api.consider([{ aimAt: { x: 35, y: 60 } }], 1)).toEqual({ ok: true });
            await vi.advanceTimersByTimeAsync(4000);
            expect(seen(35, 60)).toBe(true);
            // with the ways of the balls, not while the cue swings over (SNKR-164)
            const shots = tries.filter((thought): thought is ThoughtOnTable => thought !== undefined);
            expect(shots.length).toBeGreaterThan(tries.length / 2);
            expect(shots.every(({ cue }) => cue.length > 1)).toBe(true);
            expect(shots.every(({ over }) => over.length > 4)).toBe(true);
            expect(api.consider([{ aimAt: { x: 35, y: 60 } }], 0)).toMatchObject({ ok: false });
            expect(api.consider([], 1)).toMatchObject({ ok: false });

            // the shot at once: no thought after it
            expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 }, 1)).toMatchObject({ ok: true });
            expect(fired).toHaveLength(1);
            gameState.currentGameState = { playing: true, shooting: false, settingCueBall: false };
            const shown = targets.length;
            await vi.advanceTimersByTimeAsync(5000);
            expect(targets).toHaveLength(shown);
            expect(tries.at(-1)).toBeUndefined();
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows the thinking as the players set it: at once, off: only the ghost ball (SNKR-164)', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, tries, ghosts } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            await vi.advanceTimersByTimeAsync(300);
            // the balls roll instead of the ghost ball that stands
            expect(tries.at(-1)).toMatchObject({ look: 'ghosts' });
            expect(ghosts.at(-1)).toBeNull();
            displaySettings.thinking = 'lines';
            await vi.advanceTimersByTimeAsync(50);
            expect(tries.at(-1)).toMatchObject({ look: 'lines' });
            expect(ghosts.at(-1)).not.toBeNull();
            displaySettings.thinking = 'off';
            await vi.advanceTimersByTimeAsync(50);
            expect(tries.at(-1)).toBeUndefined();
            expect(ghosts.at(-1)).not.toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('the balls of a thought go as hard as the shot is to be played (SNKR-164)', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, tries } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            const goneWith = async (power: number) => {
                expect(api.consider([{ aimAt: { x: 60, y: 40 }, power }], 1)).toEqual({ ok: true });
                await vi.advanceTimersByTimeAsync(9000);
                return Math.max(...tries.map(thought => thought?.pace.at(-1)?.way ?? 0));
            };
            const soft = await goneWith(30);
            expect(await goneWith(60)).toBeGreaterThan(soft);
            expect(api.consider([{ aimAt: { x: 60, y: 40 }, power: 120 }], 1)).toMatchObject({ ok: false });
        } finally {
            vi.useRealTimers();
        }
    });

    it('the ghost ball touches the ball or the cushion hit first, none while the cue swings over (SNKR-159)', async () => {
        displaySettings.thinking = 'direction';
        vi.useFakeTimers();
        try {
            const { api, gameState, ghosts, targets } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            await vi.advanceTimersByTimeAsync(300);
            // the only red seen, not the one behind the blue: aimed at its centre, the ghost 2 radii before it
            expect(targets.every(each => each?.getX() === 60 && each.getY() === 40)).toBe(true);
            expect(ghosts.at(-1)!.getDistance(Point.create(60, 40))).toBeCloseTo(2);

            // a point on the empty cloth: the ghost at the side cushion behind it
            api.consider([{ aimAt: { x: 70, y: 145 } }], 1);
            await vi.advanceTimersByTimeAsync(4000);
            const atCushion = ghosts.filter((ghost, index) => ghost && targets[index]?.getX() === 70);
            expect(atCushion.length).toBeGreaterThan(0);
            atCushion.forEach(ghost => {
                expect(ghost!.getX()).toBeCloseTo(94);
                expect(ghost!.getY()).toBeCloseTo(121);
            });
            // on the way from one to the other
            const swinging = ghosts.filter((_, index) => ![60, 70].includes(targets[index]!.getX()));
            expect(swinging.length).toBeGreaterThan(5);
            expect(swinging.every(ghost => ghost === null)).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it.each([{ y: 162.5, shown: false }, { y: 160.5, shown: true }])('the ghost ball that would lie on the cue ball is not shown: a ball at $y, the cue ball at 165 (SNKR-159)', ({ y, shown }) => {
        const { api, game, gameState, ghosts } = setup();
        game.getBallSet().map(ball => ball)[1].setPosition(Point.create(50, y));
        gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        expect(api.aim({ aimAt: { x: 50, y } })).toEqual({ ok: true });
        expect(ghosts).toHaveLength(1);
        expect(ghosts[0] !== null).toBe(shown);
    });

    it('looks at no ball on while all of them are hidden: no cue on the table (SNKR-159)', async () => {
        vi.useFakeTimers();
        try {
            const { api, game, gameState, targets } = setup();
            // the other red gone, the one left is behind the blue
            game.getBallSet().map(ball => ball)[2].setPotted();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            await vi.advanceTimersByTimeAsync(3000);
            expect(targets).toEqual([null]);
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not try a shot straight into a ball that may not be hit first (SNKR-159)', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, targets } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            // the blue stands before the red
            expect(api.consider([{ aimAt: { x: 50, y: 40 } }], 1)).toEqual({ ok: true });
            expect(api.simulate([{ aimAt: { x: 50, y: 40 }, power: 30 }], 1)).toMatchObject({ ok: true, results: [{ blocked: true, firstTouched: 4 }], simulationsLeft: 1000 });
            await vi.advanceTimersByTimeAsync(4000);
            expect(targets.some(each => each?.getX() === 50 && each.getY() === 40)).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it('carries the cue ball in hand to the places it thinks about, and puts it only where told (SNKR-162)', async () => {
        vi.useFakeTimers();
        try {
            const { api, game, gameState, held, targets, fired } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            await vi.advanceTimersByTimeAsync(300);
            const start = game.getCueBall().getPosition();
            const [one, other] = [{ x: 45, y: 163 }, { x: 55, y: 164 }];
            // the last place is not in the D
            expect(api.consider([{ aimAt: { x: 60, y: 42 }, cueBallAt: one }, { aimAt: { x: 60, y: 41 }, cueBallAt: other }, { aimAt: { x: 60, y: 42 }, cueBallAt: { x: 50, y: 100 } }], 1)).toEqual({ ok: true });
            await vi.advanceTimersByTimeAsync(8000);
            const seen = (place: { x: number; y: number }) => held.some(ball => ball?.height === 0 && ball.at.getDistance(Point.create(place.x, place.y)) < 1e-9);
            expect([one, other].map(seen)).toEqual([true, true]);
            expect(held.every(ball => ball && ball.under.getY() > 160)).toBe(true);
            expect(Math.max(...held.map(ball => ball!.height))).toBeCloseTo(1);
            // no cue while the ball is in the air; the ball of the game has not moved
            expect(targets).toContain(null);
            expect(game.getCueBall().getPosition()).toEqual(start);

            // put to one of them: carried there, the shot thought about from there shown, then played from there
            expect(api.placeCueBall(one, 1)).toEqual({ ok: true });
            expect(game.getCueBall().getPosition()).toEqual(Point.create(one.x, one.y));
            await vi.advanceTimersByTimeAsync(1500);
            expect(held.at(-1)).toBeNull();
            expect(targets.at(-1)).toEqual(Point.create(60, 42));
            const shooting = api.shoot({ aimAt: { x: 60, y: 42 }, power: 30, showFor: 100 }, 1);
            await vi.advanceTimersByTimeAsync(10000);
            expect(await shooting).toMatchObject({ ok: true });
            expect(fired).toHaveLength(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('waits with the shot till the cue ball just put elsewhere is carried there (SNKR-162)', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, held, targets } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            await vi.advanceTimersByTimeAsync(300);
            expect(api.placeCueBall({ x: 45, y: 163 }, 1)).toEqual({ ok: true });
            const shooting = api.shoot({ aimAt: { x: 60, y: 42 }, power: 30, showFor: 100 }, 1);
            await vi.advanceTimersByTimeAsync(200);
            expect(held.at(-1)!.height).toBeGreaterThan(0);
            expect(targets.at(-1)).toBeNull();
            await vi.advanceTimersByTimeAsync(10000);
            expect(await shooting).toMatchObject({ ok: true });
            expect(held.at(-1)).toBeNull();
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not carry the cue ball that is not in hand: a shot simulated from another place is not shown (SNKR-162)', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, held } = setup();
            api.setLevels([null, 'efren'], 1);
            gameState.currentPlayer = 1;
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            await vi.advanceTimersByTimeAsync(300);
            expect(api.simulate([{ aimAt: { x: 60, y: 42 }, power: 20, cueBallAt: { x: 45, y: 163 } }], 1)).toMatchObject({ ok: true });
            await vi.advanceTimersByTimeAsync(5000);
            expect(held).toEqual([]);
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not move the cue of a human, nor think in the turn of the other player (SNKR-140)', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, targets } = setup();
            api.setLevels([null, 'club'], 1);
            gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
            await vi.advanceTimersByTimeAsync(1000);
            // Claude simulates while the human is at the table
            api.simulate([{ aimAt: { x: 60, y: 41 }, power: 20 }], 1);
            await vi.advanceTimersByTimeAsync(3000);
            expect(targets).toEqual([]);
        } finally {
            vi.useRealTimers();
        }
    });

    it('refuses a shot of the other player, a wrong power or spin, and changes nothing', async () => {
        const { api, fired } = setup();

        expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 }, 1)).toEqual({ ok: false, error: 'it is the turn of the player 0' });
        expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 0, showFor: 0 })).toMatchObject({ ok: false });
        expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 120, showFor: 0 })).toMatchObject({ ok: false });
        expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, spin: { forward: 1, side: 1 }, showFor: 0 })).toMatchObject({ ok: false });
        expect(await api.shoot({ aimAt: { x: 50, y: 165 }, power: 50, showFor: 0 })).toMatchObject({ ok: false });
        expect(fired).toHaveLength(0);
    });

    it('plays the shot with the error of the level of the player at the table, the same for the same seed', async () => {
        const play = async (seed: number, player?: number) => {
            const { api, fired, shotListeners, game } = setup();
            api.setLevels(['amateur', 'efren'], seed);
            const result = await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 }, player);
            shotListeners.forEach(listener => listener(new ShotRecorder([], null), { points: [0, 0], winner: null, message: null, choices: [] } as unknown as ShotOutcome<FrameState>, 0));
            return { result, fired, game };
        };
        const first = await play(7);
        const again = await play(7);

        expect(first.result.ok).toBe(true);
        if (!first.result.ok) {
            return;
        }
        expect(first.result.executed).toEqual(again.result.ok && again.result.executed);
        expect(first.result.executed.aimAt).not.toEqual({ x: 50, y: 41 });
        // the cue goes where the executed shot says
        const direction = Point.create(50, 165).createVectorTo(Point.create(first.result.executed.aimAt.x, first.result.executed.aimAt.y)).normalize(first.result.executed.power / 100 * 5);
        expect(first.fired[0].getX()).toBeCloseTo(direction.getX(), 9);
        expect(first.fired[0].getY()).toBeCloseTo(direction.getY(), 9);
        // the level of the player at the table: passing the other player changes nothing
        expect(await play(7, 1).then(each => each.result)).toEqual({ ok: false, error: 'it is the turn of the player 0' });
    });

    it('plays with the own traits of the seat, not those of its level, and tells them in the state (SNKR-142)', async () => {
        const { api, gameState } = setup();
        const traits = { accuracy: 100, touch: 100, eye: 100, head: 20, courage: 0 };
        gameState.seats = [{ kind: 'claude', level: 'amateur', traits }, { kind: 'claude', level: 'club' }];
        await nextTick();

        const [first, second] = api.getState().players;
        expect(first).toMatchObject({ level: 'amateur', claude: { traits, own: true, sees: 'amateur', errors: { aim: 0, eye: 0, power: 0, spin: 0, blunder: 0 } } });
        expect(second).toMatchObject({ level: 'club', claude: { own: false, sees: 'club' } });
        // a perfect hand: exactly the shot asked, though made from the amateur
        expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 })).toMatchObject({ ok: true, executed: { aimAt: { x: 50, y: 41 }, power: 50 } });
    });

    it('tells the shot as played in shotCompleted, and the level in turn', async () => {
        const { api, gameState, events, shotListeners } = setup();
        api.setLevels([null, 'efren'], 1);
        gameState.currentPlayer = 1;
        await nextTick();
        const result = await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, spin: { forward: 0.2, side: 0 }, showFor: 0 });
        shotListeners.forEach(listener => listener(new ShotRecorder([], null), { points: [0, 0], winner: null, message: null, choices: [] } as unknown as ShotOutcome<FrameState>, 1));

        expect(events.find(event => event.type === 'turn')).toMatchObject({ player: 1, level: 'efren', planDepth: 5, simulations: 1000 });
        // Efren: exactly the shot asked
        expect(result).toEqual({ ok: true, executed: { aimAt: { x: 50, y: 41 }, power: 50, spin: { forward: 0.2, side: 0 } } });
        expect(events.find(event => event.type === 'shotCompleted')).toMatchObject({ executed: { aimAt: { x: 50, y: 41 }, power: 50 } });
        expect(api.getState().players.map(player => player.level)).toEqual([null, 'efren']);
        expect(api.setLevels(['wizard' as never, null])).toMatchObject({ ok: false });
    });

    it('refuses to play while the balls roll', async () => {
        const { api, gameState } = setup();
        gameState.currentGameState = { playing: true, shooting: false, settingCueBall: false };

        expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 })).toEqual({ ok: false, error: 'the player cannot play now (rolling)' });
    });

    it('puts the cue ball in hand only in the zone', () => {
        const { api, game } = setup();

        expect(api.placeCueBall({ x: 50, y: 100 })).toMatchObject({ ok: false });
        expect(api.placeCueBall({ x: 52, y: 163 })).toEqual({ ok: true });
        expect(game.getCueBall().getPosition().getX()).toBe(52);
    });

    it('declares only what the rules let declare', () => {
        const { api, gameState } = setup();
        expect(api.call({ ball: 1 })).toMatchObject({ ok: false });

        // pool: the ball and the pocket
        gameState.callOptions = { pocket: true, safety: true };
        expect(api.call({ ball: 3 })).toEqual({ ok: false, error: 'declare the pocket too (its id)' });
        expect(api.call({ ball: 0, pocket: 1 })).toMatchObject({ ok: false });
        expect(api.call({ ball: 3, pocket: 1 })).toEqual({ ok: true });
        expect(api.getState().turn.call).toMatchObject({ ball: 3, pocket: 1 });
        expect(api.callSafety()).toEqual({ ok: true });
        expect(api.callPushOut()).toMatchObject({ ok: false });

        // snooker: only a ball on may be nominated
        gameState.callOptions = { pocket: false, safety: false };
        expect(api.call({ ball: 3 })).toEqual({ ok: false, error: 'this ball cannot be nominated' });
        expect(api.call({ ball: 1 })).toEqual({ ok: true });
    });

    // WPA 1.7: the ball and the pocket, or a safety; 6.5: no safety at 10-ball; WPBSA S2 R12: the nominated ball
    it('plays nothing before the declaration when the players must declare (SNKR-155)', async () => {
        const { api, fired, gameState } = setup();
        const shoot = () => api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 });
        gameState.callOptions = { pocket: true, safety: false };
        expect(api.getState().turn.callRequired).toBe(false);
        displaySettings.mustCall = true;
        try {
            expect(api.getState().turn.callRequired).toBe(true);
            expect(await shoot()).toEqual({ ok: false, error: 'the players must declare here: the ball and the pocket first (call), also when you play safe' });
            gameState.callOptions = { pocket: false, safety: false };
            expect(await shoot()).toEqual({ ok: false, error: 'the players must declare here: nominate the ball first (call)' });
            expect(fired).toHaveLength(0);
            expect(api.call({ ball: 1 })).toEqual({ ok: true });
            expect(await shoot()).toMatchObject({ ok: true });
            // nothing to declare
            gameState.call = null;
            gameState.callOptions = null;
            expect(await shoot()).toMatchObject({ ok: true });
            expect(fired).toHaveLength(2);
        } finally {
            displaySettings.mustCall = false;
        }
    });

    it('declares a pool ball by its number too, whatever its id (SNKR-110)', () => {
        const { api, game, gameState } = setup();
        setPoolBalls(game);
        gameState.callOptions = { pocket: true, safety: true };

        // the 2 has the id 2, the 8 the id 0
        expect(api.call({ number: 8, pocket: 1 })).toEqual({ ok: true });
        expect(api.getState().turn.call).toMatchObject({ ball: 0, pocket: 1 });
        expect(api.call({ number: 5, pocket: 1 })).toMatchObject({ ok: false });
        expect(api.call({ number: 0, pocket: 1 })).toMatchObject({ ok: false });
        expect(api.call({ ball: 2, number: 2, pocket: 1 })).toMatchObject({ ok: false, error: expect.stringContaining('not both') });
    });

    it('lets only the deciding player answer the question', () => {
        const { api, gameState, chosen } = setup();
        gameState.choice = { title: 'Foul', description: '', options: ['Play', 'Put back'], decider: 1 };

        expect(api.getState().turn.phase).toBe('question');
        expect(api.choose(0, 0)).toEqual({ ok: false, error: 'the other player answers this question' });
        expect(api.choose(5, 1)).toMatchObject({ ok: false });
        expect(api.choose(1, 1)).toEqual({ ok: true });
        expect(chosen).toEqual([1]);
    });
});

describe('the API of the player: the simulation', () => {
    it('simulates several shots and leaves the table as it was', () => {
        const { api, game } = setup();
        const before = game.getBallSet().map(ball => [ball.getPosition().getX(), ball.getPosition().getY(), ball.isPotted()]);
        const result = api.simulate([
            // the blue stands between the white and the first red: not simulated (SNKR-159)
            { aimAt: { x: 50, y: 41 }, power: 40 },
            { aimAt: { x: 60, y: 41 }, power: 40 },
            { aimAt: { x: 40, y: 161 }, power: 20, cueBallAt: { x: 55, y: 163 } },
        ]);

        expect(result).toMatchObject({ ok: true, truncated: false });
        expect(result.ok && result.results.map(each => each.firstTouched)).toEqual([4, 2, 3]);
        expect(result.ok && result.results.map(each => 'blocked' in each)).toEqual([true, false, true]);
        expect(game.getBallSet().map(ball => [ball.getPosition().getX(), ball.getPosition().getY(), ball.isPotted()])).toEqual(before);
    });

    it('gives each level its simulations a shot, again after the shot of the player (SNKR-65)', async () => {
        const { api } = setup();
        const shot = { aimAt: { x: 60, y: 41 }, power: 40 };
        api.setLevels(['club', 'amateur'], 1);
        // the club player: 10 a shot, in as many calls as he likes
        expect(api.simulate(Array.from({ length: 6 }, () => shot), 0)).toMatchObject({ ok: true, truncated: false, simulationsLeft: 4 });
        const over = api.simulate(Array.from({ length: 6 }, () => shot), 0);
        expect(over).toMatchObject({ ok: true, truncated: true, simulationsLeft: 0 });
        expect(over.ok && over.results).toHaveLength(4);
        expect(api.simulate([shot], 0)).toEqual({ ok: false, error: 'no simulations left before this shot: the level gives 10 a shot' });
        // the amateur has his own one
        expect(api.simulate([shot, shot], 1)).toMatchObject({ ok: true, truncated: true, simulationsLeft: 0 });
        // after his shot the club player has 10 again
        expect(await api.shoot({ ...shot, showFor: 0 }, 0)).toMatchObject({ ok: true });
        expect(api.simulate([shot], 0)).toMatchObject({ ok: true, simulationsLeft: 9 });
    });

    it('refuses the simulation when the level does not allow it, and wrong shots', () => {
        const levels = setup().api;
        // the master plays from experience only (SNKR-80)
        levels.setLevels(['master', 'efren'], 1);
        expect(levels.simulate([{ aimAt: { x: 50, y: 41 }, power: 40 }], 0)).toEqual({ ok: false, error: 'the level of the player does not let simulate shots' });
        expect(levels.simulate([{ aimAt: { x: 50, y: 41 }, power: 40 }])).toMatchObject({ ok: false, error: 'say which player simulates (player 0 or 1)' });
        expect(levels.simulate([{ aimAt: { x: 50, y: 41 }, power: 40 }], 1)).toMatchObject({ ok: true });

        const { api } = setup();
        expect(api.simulate([])).toMatchObject({ ok: false });
        expect(api.simulate([{ aimAt: { x: 50, y: 41 }, power: 40 }, { aimAt: { x: 50, y: 41 }, power: 400 }])).toMatchObject({ ok: false, error: expect.stringMatching(/^shot 1: power/) });
    });
});

describe('the API of the player: what Claude says', () => {
    it('keeps the plan with the ids of the balls and tells it as an event, the text as given', () => {
        const { api, events } = setup();
        const result = api.say({ kind: 'plan', text: '<b>red</b>, then the blue', plan: [{ ball: 1, pocket: 0, cueBallAt: { x: 50, y: 60 }, kind: 'pot' }, { ball: 4 }], cuePath: [{ x: 50, y: 165 }, { x: 50, y: 60 }] });

        expect(result).toMatchObject({ ok: true, message: { kind: 'plan', player: 0, text: '<b>red</b>, then the blue', expiresAt: null } });
        expect(api.getMessages().plans[0]).toMatchObject({ plan: [{ ball: 1, pocket: 0, cueBallAt: { x: 50, y: 60 }, kind: 'pot' }, { ball: 4 }] });
        expect(events.at(-1)).toMatchObject({ type: 'said', message: { kind: 'plan' } });
        expect(api.say({ kind: 'debug', text: 'thinking' }, 1)).toMatchObject({ ok: true, message: { player: 1 } });
        // the commentator is no player, whoever is at the table (SNKR-83)
        expect(api.say({ kind: 'commentary', text: 'what a pot!' }, 1)).toMatchObject({ ok: true, message: { player: null } });
        expect(api.getMessages().commentary?.text).toBe('what a pot!');
        expect(api.getMessages().comments).toEqual([null, null]);
        expect(api.getMessages().log.map(message => message.kind)).toEqual(['plan', 'debug', 'commentary']);
    });

    it('takes a pool ball of the plan by its number too, and keeps the plan with the ids (SNKR-110)', () => {
        const { api, game } = setup();
        setPoolBalls(game);

        // the 8 has the id 0, the 2 the id 2, the 9 the id 3
        expect(api.say({ kind: 'plan', text: '2, then 9 off the 8', plan: [{ number: 2, pocket: 0 }, { number: 9, kind: 'combo', via: [8] }] })).toMatchObject({ ok: true });
        expect(api.getMessages().plans[0]?.plan).toEqual([{ ball: 2, pocket: 0 }, { ball: 3, kind: 'combo', via: [0] }]);
        // the ids as before
        expect(api.say({ kind: 'plan', text: 'the 8', plan: [{ ball: 0 }] })).toMatchObject({ ok: true });
        expect(api.getMessages().plans[0]?.plan).toEqual([{ ball: 0 }]);

        expect(api.say({ kind: 'plan', text: 'a', plan: [{ number: 5 }] })).toMatchObject({ ok: false, error: expect.stringMatching(/^plan 0: number/) });
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ number: 0 }] })).toMatchObject({ ok: false });
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ number: 2, via: [5] }] })).toMatchObject({ ok: false, error: expect.stringContaining('numbers') });
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ ball: 2, number: 2 } as never] })).toMatchObject({ ok: false, error: expect.stringContaining('not both') });
    });

    it('draws what the commentator tells at its words, in the turn of Claude, till the shot (SNKR-158)', async () => {
        const { api, gameState, pens } = setup();
        gameState.seats = [{ kind: 'claude', level: 'pro' }, HUMAN];
        const said = api.say({ kind: 'commentary', text: 'Here [r1] the red, [x 20,20] and there [9]!' });
        expect(said).toMatchObject({ ok: true, message: { text: 'Here the red, and there!' }, notes: ['[9]: no ball 9 on the table'] });
        const message = api.commentary()!;
        expect(message.drawings).toHaveLength(2);

        api.commentaryHeard(message, 0);
        expect(pens).toHaveLength(0);
        api.commentaryHeard(message, 5);
        expect(pens.at(-1)).toMatchObject([{ shape: { kind: 'ball', ways: [] }, gone: null }]);
        api.commentaryEnded(message);
        expect(pens.at(-1)?.map(({ gone }) => gone === null)).toEqual([false, false]);

        // gone with the shot, and nothing of the words from before it is drawn later
        gameState.currentGameState = { playing: true, shooting: false, settingCueBall: false };
        await nextTick();
        expect(pens.at(-1)).toEqual([]);
        gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        await nextTick();
        const drawn = pens.length;
        api.commentaryHeard(message, 100);
        expect(pens).toHaveLength(drawn);
    });

    it('the drawing of the commentator stays till the shot when only it is seen, and is not drawn when only the thinking is', () => {
        const { api, gameState, pens } = setup();
        gameState.seats = [{ kind: 'claude', level: 'pro' }, HUMAN];
        api.say({ kind: 'commentary', text: '[r1] the red' });
        try {
            displaySettings.commentary = 'thinking';
            api.commentaryEnded(api.commentary()!);
            expect(pens).toHaveLength(0);
            displaySettings.commentary = 'commentator';
            api.commentaryEnded(api.commentary()!);
            expect(pens.at(-1)).toMatchObject([{ gone: null }]);
        } finally {
            displaySettings.commentary = 'both';
        }
    });

    it('takes the drawing off the table when the commentator is turned off (SNKR-210)', () => {
        const { api, gameState, pens } = setup();
        gameState.seats = [{ kind: 'claude', level: 'pro' }, HUMAN];
        api.say({ kind: 'commentary', text: 'Here [r1] the red, [x 20,20] and there' });
        api.commentaryHeard(api.commentary()!, 5);
        expect(pens.at(-1)).toHaveLength(1);
        api.commentarySilenced();
        expect(pens.at(-1)).toEqual([]);
    });

    it('knows whose words the commentary is, now and in a replay, and draws only when it is asked to (SNKR-172, SNKR-173)', () => {
        const { api, gameState } = setup();
        gameState.seats = [{ kind: 'claude', level: 'pro' }, HUMAN];
        try {
            commentatorChoices.first.id = 'bajarski';
            commentatorChoices.two = true;
            api.say({ kind: 'commentary', text: '1: Here [r1] the red. 2: I see.' });
            expect(api.commentary()).toMatchObject({ text: 'Here the red. I see.', by: ['bajarski', expect.any(String)], turns: [{ at: 0, who: 0 }, { at: 14, who: 1 }] });
            expect(api.commentary()!.drawings).toHaveLength(1);
            expect(api.say({ kind: 'commentary', text: 'So.', by: ['loftus'] })).toMatchObject({ message: { by: ['loftus'] } });
            expect(api.say({ kind: 'comment', text: 'So.', by: ['loftus'] })).toMatchObject({ ok: false });
            commentatorChoices.draws = false;
            expect(api.say({ kind: 'commentary', text: 'Here [r1] the red' })).toMatchObject({ ok: true, notes: ['the drawing is turned off'] });
        } finally {
            Object.assign(commentatorChoices, { two: false, first: { id: null, voice: null }, draws: true });
        }
    });

    it('draws nothing in the turn of a human nor while the balls roll: the words are said and the reason told', () => {
        const { api, gameState } = setup();
        const why = () => api.say({ kind: 'commentary', text: 'Here [r1] the red' });
        expect(why()).toMatchObject({ ok: true, message: { text: 'Here the red' }, notes: ['nothing is drawn in the turn of a human'] });
        expect(api.commentary()?.drawings).toBeUndefined();
        gameState.seats = [{ kind: 'claude', level: 'pro' }, HUMAN];
        gameState.currentGameState = { playing: true, shooting: false, settingCueBall: false };
        expect(why()).toMatchObject({ ok: true, notes: ['nothing is drawn while the balls roll'] });
        expect(api.say({ kind: 'commentary', text: '[r1]' })).toMatchObject({ ok: false });
    });

    it('refuses wrong messages', () => {
        const { api } = setup();

        expect(api.say({ kind: 'shout' as never, text: 'a' })).toMatchObject({ ok: false, error: 'kind is one of debug, plan, comment, commentary' });
        expect(api.say({ kind: 'debug', text: ' ' })).toMatchObject({ ok: false });
        expect(api.say({ kind: 'debug', text: 'a', plan: [{ ball: 1 }] })).toMatchObject({ ok: false, error: 'plan and cuePath only with the kind plan' });
        expect(api.say({ kind: 'plan', text: 'a', plan: [] })).toMatchObject({ ok: false });
        // the cue ball, a ball that is not there
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ ball: 0 }] })).toMatchObject({ ok: false, error: expect.stringMatching(/^plan 0: ball/) });
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ ball: 1 }, { ball: 9 }] })).toMatchObject({ ok: false, error: expect.stringMatching(/^plan 1: ball/) });
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ ball: 1, pocket: 6 }] })).toMatchObject({ ok: false, error: expect.stringMatching(/pocket/) });
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ ball: 1, cueBallAt: { x: 1 } as never }] })).toMatchObject({ ok: false });
        expect(api.say({ kind: 'plan', text: 'a', plan: [{ ball: 1, via: [0] }] })).toMatchObject({ ok: false });
        expect(api.say({ kind: 'comment', text: 'a', ttl: 0 })).toMatchObject({ ok: false });
        expect(api.say({ kind: 'debug', text: 'a' }, 2)).toMatchObject({ ok: false });
        expect(api.getMessages().log).toHaveLength(0);
    });

    it('the plan is gone when the other player comes to the table, with the next plan or after its ttl', async () => {
        const { api, gameState } = setup();
        api.say({ kind: 'plan', text: 'first', plan: [{ ball: 1 }] });
        gameState.currentGameState = { playing: true, shooting: false, settingCueBall: false };
        await nextTick();
        gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        await nextTick();
        // the same player stays at the table: the plan stays
        expect(api.getMessages().plans[0]?.text).toBe('first');

        api.say({ kind: 'plan', text: 'second', plan: [{ ball: 2 }] });
        expect(api.getMessages().plans[0]?.text).toBe('second');

        gameState.currentPlayer = 1;
        await nextTick();
        expect(api.getMessages().plans[0]).toBeNull();

        const now = Date.now();
        const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
        api.say({ kind: 'comment', text: 'nice', ttl: 1000 }, 1);
        clock.mockReturnValue(now + 999);
        expect(api.getMessages().comments[1]?.text).toBe('nice');
        clock.mockReturnValue(now + 1000);
        expect(api.getMessages().comments[1]).toBeNull();
        clock.mockRestore();
        expect(api.getMessages().log.map(message => message.text)).toEqual(['first', 'second', 'nice']);
    });
});

describe('the API of the player: people and Claude', () => {
    it('takes the levels from the seats of the match', async () => {
        const { api, gameState } = setup();
        gameState.seats = [HUMAN, { kind: 'claude', level: 'pro' }];
        await nextTick();

        expect(api.getState().players.map(player => player.level)).toEqual([null, 'pro']);
    });

    it('does not play nor answer for a human', async () => {
        const { api, gameState, fired, chosen } = setup();
        gameState.seats = [HUMAN, { kind: 'claude', level: 'pro' }];
        await nextTick();

        expect(await api.shoot({ aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 })).toEqual({ ok: false, error: 'a human plays now' });
        expect(api.placeCueBall({ x: 50, y: 165 })).toEqual({ ok: false, error: 'a human plays now' });
        expect(fired).toHaveLength(0);

        gameState.choice = { title: 'Foul', description: '', options: ['play', 'put back'], decider: 0 };
        expect(api.choose(0)).toEqual({ ok: false, error: 'a human answers this question' });
        gameState.choice = { title: 'Foul', description: '', options: ['play', 'put back'], decider: 1 };
        expect(api.choose(1, 1)).toEqual({ ok: true });
        // a message for anybody: Claude may close it too
        gameState.choice = { title: 'Frame', description: '', options: ['continue'], decider: null };
        expect(api.choose(0)).toEqual({ ok: true });
        expect(chosen).toEqual([1, 0]);
    });
});

describe('the API of the player: Claude held back (SNKR-153)', () => {
    const setupClaude = async () => {
        const all = setup();
        all.gameState.seats = [{ kind: 'claude', level: 'pro' }, HUMAN];
        all.gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        await nextTick();
        return all;
    };
    const shot = { aimAt: { x: 50, y: 41 }, power: 50, showFor: 0 };
    const held = { ok: false, error: expect.stringContaining('Claude is held back') as string };

    it('takes no shot nor answer of Claude, and tells the turn again when it may play', async () => {
        const { api, gameState, events, fired, chosen } = await setupClaude();
        const turns = () => events.filter(event => event.type === 'turn').length;
        expect(turns()).toBe(1);

        gameState.claudeHeld = true;
        await nextTick();
        expect(api.getState().turn.phase).toBe('held');
        expect(await api.shoot(shot)).toMatchObject(held);
        expect(fired).toHaveLength(0);
        // it may still think
        expect(api.simulate([{ aimAt: { x: 50, y: 41 }, power: 20 }], 0)).toMatchObject({ ok: true });

        gameState.claudeHeld = false;
        await nextTick();
        expect(turns()).toBe(2);
        expect(await api.shoot(shot)).toMatchObject({ ok: true });

        gameState.choice = { title: 'Foul', description: '', options: ['a', 'b'], decider: 0 };
        gameState.claudeHeld = true;
        await nextTick();
        expect(api.choose(0)).toMatchObject(held);
        gameState.claudeHeld = false;
        await nextTick();
        expect(events.at(-1)).toMatchObject({ type: 'question' });
        expect(api.choose(1)).toMatchObject({ ok: true });
        expect(chosen).toEqual([1]);
    });

    it('the balls roll and the human plays and answers as always; Claude waits once its turn comes', async () => {
        const { api, gameState, events } = await setupClaude();
        gameState.claudeHeld = true;
        gameState.currentGameState = { playing: true, shooting: false, settingCueBall: false };
        expect(api.getState().turn.phase).toBe('rolling');
        gameState.currentPlayer = 1;
        gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        expect(api.getState().turn.phase).toBe('aiming');
        gameState.choice = { title: 'Foul', description: '', options: ['a', 'b'], decider: 1 };
        expect(api.getState().turn.phase).toBe('question');
        gameState.choice = null;
        await nextTick();

        const told = events.length;
        gameState.currentPlayer = 0;
        await nextTick();
        expect(api.getState().turn.phase).toBe('held');
        expect(events).toHaveLength(told);
        gameState.claudeHeld = false;
        await nextTick();
        expect(events.at(-1)).toMatchObject({ type: 'turn', player: 0 });
    });

    it('stops a shot already shown but not played yet', async () => {
        vi.useFakeTimers();
        try {
            const { api, gameState, fired } = await setupClaude();
            const shooting = api.shoot({ ...shot, showFor: 500 });
            await vi.advanceTimersByTimeAsync(1000);
            gameState.claudeHeld = true;
            await vi.advanceTimersByTimeAsync(10000);
            expect(await shooting).toMatchObject(held);
            expect(fired).toHaveLength(0);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('the API of the player: the plan on the table', () => {
    it('draws the plan of the player at the table, and no more when the other one comes', async () => {
        const { api, game, gameState, plans } = setup();
        api.say({ kind: 'plan', text: 'red, then blue', plan: [{ ball: 1, pocket: 0, cueBallAt: { x: 50, y: 60 } }, { ball: 4 }], cuePath: [{ x: 50, y: 165 }, { x: 50, y: 60 }] });
        await nextTick();

        const balls = game.getBallSet().map(ball => ball);
        expect(plans.at(-1)).toMatchObject({ steps: [{ number: 1, ball: balls[1] }, { number: 2, ball: balls[4], ways: [], through: [], cueBallAt: null }] });
        expect(plans.at(-1)!.steps[0].cueBallAt!.getY()).toBe(60);

        gameState.currentPlayer = 1;
        await nextTick();
        expect(plans.at(-1)).toBeNull();
    });

    it('draws the ways off the cushions and through other balls, and the balls the shot goes through (SNKR-151)', async () => {
        const { api, game, plans } = setup();
        const rails = { rails: [3] };
        expect(api.say({ kind: 'plan', text: 'bank', plan: [{ ball: 1, pocket: 2, kind: 'bank', ...rails, cueBallAt: { x: 30, y: 60 } }, { ball: 4, pocket: 0, via: [2], kind: 'combo' }] })).toMatchObject({ ok: true });
        await nextTick();
        const [bank, combo] = plans.at(-1)!.steps;
        expect(bank.ways).toHaveLength(1);
        // to the cushion of the rail 3 (x 95, the ball touches it with its edge), then into the pocket
        expect(bank.ways[0]).toHaveLength(3);
        expect(bank.ways[0][1].getX()).toBeCloseTo(94);
        expect(bank.through).toEqual([]);
        expect(combo.ways).toHaveLength(2);
        expect(combo.through[0]).toBe(game.getBallSet().map(ball => ball)[2]);

        expect(api.say({ kind: 'plan', text: 'a', plan: [{ ball: 1, pocket: 2, rails: [7] }] })).toMatchObject({ ok: false, error: expect.stringContaining('rails') });
    });

    it('takes the plan off the table with the shot, till the same player tells the next one (SNKR-144)', async () => {
        const { api, gameState, plans } = setup();
        api.say({ kind: 'plan', text: 'first', plan: [{ ball: 1 }] });
        await nextTick();
        expect(plans.at(-1)?.steps).toHaveLength(1);

        gameState.currentGameState = { playing: true, shooting: false, settingCueBall: false };
        await nextTick();
        expect(plans.at(-1)).toBeNull();

        // the balls at rest, other words: the old plan does not come back
        gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        api.say({ kind: 'debug', text: 'thinking' });
        await nextTick();
        expect(plans.at(-1)).toBeNull();

        api.say({ kind: 'plan', text: 'second', plan: [{ ball: 2 }, { ball: 3 }] });
        await nextTick();
        expect(plans.at(-1)?.steps).toHaveLength(2);
    });
});

describe('the API of the player: the events', () => {
    it('tells the turn once, then the question', async () => {
        const { gameState, events } = setup();
        gameState.currentGameState = { playing: false, shooting: true, settingCueBall: false };
        await nextTick();
        gameState.notes = [[], []];
        await nextTick();
        gameState.choice = { title: 'Foul', description: '', options: ['Play', 'Put back'], decider: 1 };
        await nextTick();

        expect(events.map(event => event.type)).toEqual(['turn', 'question']);
        expect(events[0]).toMatchObject({ type: 'turn', player: 0, phase: 'aiming', seq: 1 });
        expect(events[1]).toMatchObject({ question: { decider: 1, options: ['Play', 'Put back'] }, seq: 2 });
    });

    it('tells the shot with the balls as ids and whether it was a foul', () => {
        const { game, events, shotListeners } = setup();
        const balls = game.getBallSet().map(ball => ball);
        const shot = new ShotRecorder();
        shot.update({ getFirstTouched: () => balls[4], getBallsPotted: () => [balls[1]], getEvents: () => [] });
        const outcome = {
            points: [0, 5],
            ballsToRespot: [],
            winner: null,
            choices: [],
            message: { kind: 'snookerFoul', offender: 0, fouls: [{ kind: 'wrongBallFirst', hit: balls[4] }], penalty: 5, decides: true, inHandAnywhere: false, missWarning: false },
        } as ShotOutcome<FrameState>;
        shotListeners.forEach(listener => listener(shot, outcome, 0));

        expect(events).toEqual([{
            type: 'shotCompleted',
            player: 0,
            // a shot of the mouse
            executed: null,
            potted: [1],
            firstTouched: 4,
            points: [0, 5],
            foul: true,
            message: { kind: 'snookerFoul', offender: 0, fouls: [{ kind: 'wrongBallFirst', hit: 4 }], penalty: 5, decides: true, inHandAnywhere: false, missWarning: false },
            winner: null,
            seq: 1,
        }]);
    });
});
