// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PenShape } from '../drawing';
import { texts } from '../texts/i18n';
import { TrainingApi } from '../claude/TrainingApi';
import type { PlacedBall, PlayedShot, RolledShot } from '../claude/TrainingApi';
import { displaySettings, trainingDisplay } from './displaySettings';
import type { GameSnapshot, ShotResult } from './gameRecord';
import { GameController } from './GameController';
import type { PlanOnTable } from '../table/GameRenderer';
import type { TableShape } from '../table/tableShape';
import type { Seat } from '../players/seats';
import { Point } from '../math/Point';
import { Vector } from '../math/Vector';

/** A class whose every method does nothing: no canvas, no sound, no mouse */
const { nothing, painted } = vi.hoisted(() => ({
    nothing: (called?: string[]) => class {
        constructor() {
            return new Proxy(this, { get: (_, key) => key === 'then' ? undefined : () => void called?.push(String(key)) });
        }
    },
    /** What the renderer was asked for, in order */
    painted: [] as string[],
}));

vi.mock('../table/GameRenderer', () => ({ GameRenderer: nothing(painted) }));
vi.mock('../sound/AudioPlayer', () => ({ AudioPlayer: nothing() }));
vi.mock('./TableController', () => ({ TableController: nothing() }));
vi.mock('../table/ResourceLoader', () => ({
    ResourceLoader: class {
        loadResource = () => Promise.resolve(null);
        loadResources = () => Promise.resolve([]);
        getCachedResource = () => null;
    },
}));

// Claude at both seats: no message waits for a click after a foul
const CLAUDE: Seat = { kind: 'claude', level: 'pro' };

let now = 0;
let frames: FrameRequestCallback[] = [];

/** One frame of the screen, 20 ms later */
function nextFrame(): void {
    now += 20;
    const due = frames;
    frames = [];
    due.forEach(callback => callback(now));
}

beforeEach(() => {
    now = 0;
    frames = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('fetch', async (url: string) => {
        const text = fs.readFileSync(path.join(process.cwd(), 'public', url.replace(/^\/+/, '')), 'utf8');
        return { ok: true, json: async () => JSON.parse(text) as unknown, text: async () => text };
    });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
});

async function setup() {
    const controller = new GameController();
    const results: ShotResult[] = [];
    controller.onShotResult(result => results.push(result));
    const start = () => controller.startMatch('9ball', ['A', 'B'], 5, 15, '9', '', false, [CLAUDE, CLAUDE]);
    await start();
    const id = (number: number): number => controller.getGame().getBallSet().map(ball => ball.getBallNumber()).indexOf(number);

    /** The cue ball at (28, 60), the ball of the number 20 units above it, the 9 out of the way, no other */
    const place = (number: number): void => {
        const snapshot = controller.snapshot()!;
        const balls: GameSnapshot['balls'] = snapshot.balls.map(ball => ({ ...ball, potted: true }));
        const cueBall = controller.getGame().getBallSet().map(ball => ball).indexOf(controller.getGame().getCueBall());
        balls[cueBall] = { ...balls[cueBall], x: 28, y: 60, potted: false };
        balls[id(number)] = { ...balls[id(number)], x: 28, y: 40, potted: false };
        balls[id(9)] = { ...balls[id(9)], x: 10, y: 90, potted: false };
        expect(controller.restore({ ...snapshot, balls, inHand: false })).toBeNull();
    };
    const shoot = (): void => controller.shotFired({ speed: Vector.create(0, -1.5) });
    /** Frames till the balls stop: the frame asked for after the last one is still to come (a tab in the background) */
    const roll = (): void => {
        for (let frame = 0; frame < 5000 && controller.getGameState().currentGameState.playing; frame++) {
            nextFrame();
        }
        expect(controller.getGameState().currentGameState.playing).toBe(false);
    };
    return { controller, results, start, id, place, shoot, roll };
}

// the screen may paint no frame between two shots (a hidden tab, Claude shoots by a timer): the loop of the shot before
// must not go on with the next one and judge it with its own balls hit and potted
describe('the next shot before the frame after the last one (SNKR-150)', () => {
    it('is judged by itself', async () => {
        const { results, id, place, shoot, roll } = await setup();
        place(1);
        shoot();
        roll();
        expect(results).toHaveLength(1);
        expect(results[0].firstTouched).toBe(id(1));

        // as the replay does before every shot
        place(2);
        shoot();
        roll();
        expect(results).toHaveLength(2);
        expect(results[1].firstTouched).toBe(id(2));
    });

    it('is judged by itself after the shot is taken back', async () => {
        const { controller, results, id, place, shoot, roll } = await setup();
        place(1);
        shoot();
        roll();
        (controller as unknown as { undo(): void }).undo();
        // away from the ball: nothing hit, not the 1 of the shot taken back
        controller.shotFired({ speed: Vector.create(0, 0.1) });
        roll();
        expect(results.map(result => result.firstTouched)).toEqual([id(1), null]);
    });

    it('is judged by itself in a new match', async () => {
        const { controller, results, start, id, place, shoot, roll } = await setup();
        place(1);
        shoot();
        // the new match starts with the balls rolling, the 1 hit already
        const one = controller.getGame().getBallSet().map(ball => ball)[id(1)];
        while (one.getSpeed().getLength() === 0) {
            nextFrame();
        }
        expect(controller.getGameState().currentGameState.playing).toBe(true);
        await start();
        place(2);
        shoot();
        roll();
        expect(results.map(result => result.firstTouched)).toEqual([id(2)]);
    });

    it('a shot over asks for no more frames', async () => {
        const { place, shoot, roll } = await setup();
        place(1);
        shoot();
        roll();
        expect(frames).toHaveLength(0);
    });
});

describe('the drawing of the commentator (SNKR-158)', () => {
    /** Whether the plan and the drawing are painted in the frame now, the last of the ones asked for */
    const seen = (): { plan: boolean; pen: boolean } => {
        painted.length = 0;
        nextFrame();
        return { plan: painted.includes('paintPlan'), pen: painted.includes('paintPen') };
    };
    const shape: PenShape = { kind: 'spot', at: { x: 28, y: 50 }, radius: 1 };

    afterEach(() => {
        displaySettings.commentary = 'both';
    });

    it('takes the place of the plan of Claude while it is seen, then the plan comes back; gone with the shot', async () => {
        const { controller, place, shoot } = await setup();
        place(1);
        controller.showPlan({ steps: [], cueBallAt: null } as unknown as PlanOnTable);
        controller.showPen([{ shape, since: now, gone: now + 1000 }]);
        expect(seen()).toEqual({ plan: false, pen: true });
        while (frames.length && now < 10_000) {
            painted.length = 0;
            nextFrame();
        }
        // the last frame, asked for by the drawing itself when it was gone
        expect(painted).toContain('paintPlan');
        expect(painted).not.toContain('paintPen');

        controller.showPen([{ shape, since: now, gone: null }]);
        expect(seen().pen).toBe(true);
        shoot();
        expect(seen()).toEqual({ plan: false, pen: false });
    });

    it('alone is seen with a commentator heard, the plan only without one', async () => {
        const { controller, place } = await setup();
        place(1);
        displaySettings.commentary = 'commentator';
        controller.showPlan({ steps: [], cueBallAt: null } as unknown as PlanOnTable);
        controller.showPen([]);
        expect(seen()).toEqual({ plan: true, pen: false });
        const gameState = controller.getGameState();
        gameState.muted = false;
        gameState.claudeConnection = { players: [true, true], commentator: true };
        controller.showPen([]);
        expect(seen()).toEqual({ plan: false, pen: false });
        gameState.muted = true;
        controller.showPen([]);
        expect(seen()).toEqual({ plan: true, pen: false });
    });
});

describe('the table is tried in the middle of a match (SNKR-190)', () => {
    it('a trial counts for nothing; afterwards the match stands as before', async () => {
        const { controller, results, id, place, shoot, roll } = await setup();
        place(1);
        const before = controller.snapshot()!;
        const told: unknown[] = [];
        controller.onPosition(snapshot => told.push(snapshot));
        controller.onShotFired(shot => told.push(shot));
        controller.onShotCompleted(shot => told.push(shot));

        expect(controller.isHumanAtTable()).toBe(false);
        controller.startTrial();
        // whoever's turn it is
        expect(controller.isHumanAtTable()).toBe(true);
        for (let shot = 0; shot < 2; shot++) {
            shoot();
            roll();
            expect(controller.getGameState()).toMatchObject({ trial: 'free', choice: null, currentGameState: { shooting: true } });
        }
        controller.setUpTrial([{ id: id(9), x: 28, y: 40 }]);
        expect(controller.getGameState().trial).toBe('shown');
        expect(controller.isHumanAtTable()).toBe(false);

        controller.endTrial();
        expect(controller.getGameState().trial).toBeNull();
        expect(controller.snapshot()).toEqual(before);
        expect(told).toEqual([]);
        expect(results).toEqual([]);
    });

    it('ends also with the balls rolling: they are back at once and stay there', async () => {
        const { controller, results, place, shoot, roll } = await setup();
        place(1);
        const before = controller.snapshot()!;
        controller.startTrial();
        shoot();
        for (let frame = 0; frame < 20; frame++) {
            nextFrame();
        }
        expect(controller.getGameState().currentGameState.playing).toBe(true);
        controller.endTrial();
        nextFrame();
        expect(controller.snapshot()).toEqual(before);

        // the match goes on, with the rules
        shoot();
        roll();
        expect(results).toHaveLength(1);
    });

    it('not while the balls of the match roll', async () => {
        const { controller, place, shoot } = await setup();
        place(1);
        shoot();
        controller.startTrial();
        expect(controller.getGameState().trial).toBeNull();
    });
});

describe('the training (SNKR-225)', () => {
    async function train(game = '8ball', reds = 15, table = '9') {
        const { controller, shoot, roll } = await setup();
        const told: unknown[] = [];
        controller.onPosition(snapshot => told.push(snapshot));
        controller.onShotFired(shot => told.push(shot));
        controller.onShotCompleted(shot => told.push(shot));
        await controller.startTraining(game, reds, table);
        const balls = () => controller.getGame().getBallSet().map(ball => ball);
        const places = () => balls().map(ball => ball.isPotted() ? null : [ball.getPosition().getX(), ball.getPosition().getY()]);
        /** 0: the cue ball */
        const id = (number: number): number => balls().findIndex(ball => number === 0 ? ball.getBallType() === 'white' : ball.getBallNumber() === number);
        const lie = (number: number, x: number, y: number): void => expect(controller.training.put(id(number), Point.create(x, y))).toBe(true);
        return { controller, told, balls, places, id, lie, shoot, roll, training: controller.training, state: () => controller.getGameState().training! };
    }

    it('begins with the cue ball alone; the balls are put on the table and taken off with the mouse', async () => {
        const { controller, balls, id, training, state } = await train();
        expect(controller.getGameState()).toMatchObject({ game: '8ball', trial: 'free', training: { canUndo: false, canRestore: false } });
        expect(balls().filter(ball => !ball.isPotted()).map(ball => ball.getBallType())).toEqual(['white']);
        expect(state().off.map(({ look }) => look.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

        const eight = balls()[id(8)];
        training.take(id(8));
        training.drag(Point.create(-20, 50));
        expect(eight.isPotted()).toBe(true);
        training.drag(Point.create(20, 50));
        expect(eight.isPotted()).toBe(false);
        training.release();
        expect(state().off).toHaveLength(14);

        // taken by its edge it does not jump under the mouse
        training.grab(Point.create(20.5, 50));
        training.drag(Point.create(30.5, 40));
        expect(eight.getPosition()).toMatchObject({ x: 30, y: 40 });
        training.drag(Point.create(30, 120));
        training.release();
        expect(eight.isPotted()).toBe(true);
        expect(state().off).toHaveLength(15);

        // the cue ball stays between the cushions
        const cueBall = controller.getGame().getCueBall();
        training.grab(cueBall.getPosition());
        training.drag(Point.create(-50, 50));
        expect(cueBall.isPotted()).toBe(false);
        expect(cueBall.getPosition().getX()).toBeCloseTo(controller.getGame().getTable().getPlayingSurface().x0 + cueBall.getBallRadius());
    });

    it('no ball lies on another one or in a pocket: it goes to the nearest place', async () => {
        const { controller, balls, id, lie } = await train();
        const radius = balls()[id(1)].getBallRadius();
        lie(1, 28, 50);
        lie(2, 28 + radius, 50);
        expect(balls()[id(2)].getPosition().getDistance(balls()[id(1)].getPosition())).toBeCloseTo(2 * radius, 4);
        controller.getGame().getTablePots().getPots().forEach(pot => {
            lie(3, pot.getCenter().getX(), pot.getCenter().getY());
            expect(balls()[id(3)].getPosition().getDistance(pot.getCenter())).toBeGreaterThanOrEqual(pot.getRadius());
        });
    });

    it('the shots count for nothing, the balls stay where they stop, the layout comes back exactly and plays the same', async () => {
        const { controller, told, places, lie, shoot, roll, training, state } = await train();
        lie(0, 28, 60);
        lie(1, 28.7, 40);
        lie(5, 20, 20);
        const layout = places();
        shoot();
        roll();
        const after = places();
        expect(after).not.toEqual(layout);
        expect(controller.getGameState()).toMatchObject({ trial: 'free', choice: null, currentGameState: { shooting: true } });
        shoot();
        roll();
        training.restore();
        expect(places()).toEqual(layout);
        expect(state().canRestore).toBe(false);

        shoot();
        roll();
        expect(places()).toEqual(after);
        // also while the balls roll: they stop
        training.restore();
        shoot();
        nextFrame();
        nextFrame();
        training.restore();
        nextFrame();
        expect(controller.getGameState().currentGameState).toEqual({ playing: false, shooting: true, settingCueBall: false });
        expect(places()).toEqual(layout);
        expect(told).toEqual([]);
        // the panel of the physics closed
        controller.endTrial();
        expect(controller.getGameState()).toMatchObject({ trial: 'free' });
    });

    it('a ball moved after the shots makes a new layout with the next shot, until then the old one is there', async () => {
        const { places, lie, shoot, roll, training } = await train();
        lie(0, 28, 60);
        lie(1, 28.7, 40);
        const first = places();
        shoot();
        roll();
        lie(5, 20, 70);
        training.restore();
        expect(places()).toEqual(first);

        shoot();
        roll();
        lie(5, 20, 70);
        const second = places();
        shoot();
        roll();
        training.restore();
        expect(places()).toEqual(second);

        // the table cleared by mistake
        training.clear();
        expect(places().filter(Boolean)).toHaveLength(1);
        training.restore();
        expect(places()).toEqual(second);
    });

    it('the shots and the changes are taken back one by one, also the shot that rolls, with the layout of that time', async () => {
        const { controller, places, lie, shoot, roll, training, state } = await train();
        lie(0, 28, 60);
        lie(1, 28.7, 40);
        const first = places();
        shoot();
        roll();
        const afterFirst = places();
        lie(5, 20, 70);
        const second = places();
        shoot();
        roll();
        shoot();
        nextFrame();
        nextFrame();

        training.undo();
        nextFrame();
        expect(controller.getGameState().currentGameState).toEqual({ playing: false, shooting: true, settingCueBall: false });
        training.undo();
        expect(places()).toEqual(second);
        training.undo();
        expect(places()).toEqual(afterFirst);
        training.redo();
        expect(places()).toEqual(second);
        // the ball put there after the first shot had been no layout yet
        training.restore();
        expect(places()).toEqual(first);
        expect(state().canUndo).toBe(false);

        shoot();
        roll();
        expect(places()).toEqual(afterFirst);
        training.undo();
        expect(places()).toEqual(first);
        expect(state()).toMatchObject({ canUndo: false, canRestore: false });
    });

    it('the changes made by hand and the shots are one list: a ball carried is one of it', async () => {
        const { balls, places, id, lie, shoot, roll, training, state } = await train();
        const undoAll = () => {
            const back = [];
            while (state().canUndo) {
                training.undo();
                back.push(places());
            }
            return back;
        };
        const empty = places();
        expect(state().canUndo).toBe(false);
        training.take(id(8));
        training.drag(Point.create(15, 45));
        training.drag(Point.create(20, 50));
        training.release();
        const one = places();
        // taken and let go where it lies: nothing to take back
        training.grab(balls()[id(8)].getPosition());
        training.release();
        lie(1, 28.7, 40);
        const two = places();
        shoot();
        roll();
        const shot = places();
        training.clear();
        const cleared = places();
        lie(0, 20, 70);
        const moved = places();
        // still held
        training.take(id(1));
        training.drag(Point.create(10, 80));
        expect(undoAll()).toEqual([moved, cleared, shot, two, one, empty]);
        expect(state().off).toHaveLength(15);
    });

    it('the rack is a new beginning: nothing before it is taken back or restored', async () => {
        const { places, lie, shoot, roll, training, state } = await train();
        lie(1, 28.7, 40);
        shoot();
        roll();
        training.undo();
        training.rack();
        const racked = places();
        expect(racked.filter(Boolean)).toHaveLength(16);
        expect(state()).toEqual({ off: [], canUndo: false, canRedo: false, canRestore: false, canReplay: false, replay: null, asked: null, said: null, claudeListens: false });
        shoot();
        roll();
        training.restore();
        expect(places()).toEqual(racked);
        expect(state()).toMatchObject({ canUndo: false, canRedo: false });
    });

    it('what was taken back is done again until something new is done', async () => {
        const { places, lie, shoot, roll, training, state } = await train();
        lie(0, 28, 60);
        const one = places();
        lie(1, 28.7, 40);
        const two = places();
        training.undo();
        training.undo();
        training.redo();
        expect(places()).toEqual(one);
        training.redo();
        expect(places()).toEqual(two);
        expect(state()).toMatchObject({ canUndo: true, canRedo: false });

        shoot();
        roll();
        const shot = places();
        training.undo();
        training.undo();
        expect(places()).toEqual(one);
        training.redo();
        training.redo();
        expect(places()).toEqual(shot);
        training.undo();

        // something new: the shot taken back is gone
        lie(5, 20, 70);
        expect(state().canRedo).toBe(false);
        // a shot taken back while the balls roll has no end to go to
        shoot();
        nextFrame();
        training.undo();
        expect(state().canRedo).toBe(false);
    });

    it('Claude sets the balls exactly, tries the shots and plays them (SNKR-233)', async () => {
        const { controller, places, shoot, roll, training, state } = await train();
        /** The cue strikes at once, the balls stop at once */
        const strike = async ({ aimAt, power, spin }: Parameters<ConstructorParameters<typeof TrainingApi>[1]>[0]) => {
            controller.getGameState().trial = 'shown';
            controller.getGameState().spinPower.setPower(spin.forward, spin.side);
            const speed = controller.getGame().getCueBall().getPosition().createVectorTo(Point.create(aimAt.x, aimAt.y));
            controller.shotFired({ speed: speed.normalize(power() / 100 * controller.getGame().getPhysics().getSetting('maxShotPower')) });
            roll();
            return true;
        };
        const opened: unknown[] = [];
        const api = new TrainingApi(controller, strike, async asked => {
            opened.push(asked);
            await controller.startTraining(asked.game, 15, '9', asked.rules);
            return true;
        });
        const balls = [{ ball: 'white', x: 28, y: 60 }, { ball: '15', x: 28.7, y: 40 }];
        const placedNow = () => (api.getState() as unknown as { state: { balls: PlacedBall[] } }).state.balls;
        expect(await api.set({ balls })).toMatchObject({ ok: true, state: { game: '8ball', rolling: false, balls } });
        const layout = places();
        expect(layout.filter(Boolean)).toHaveLength(2);

        const shot = { aimAt: { x: 28.4, y: 40 }, power: 30, spin: { forward: 0.3, side: 0 } };
        const tried = api.simulate([shot]);
        expect(places()).toEqual(layout);
        training.ask(true);
        controller.getGameState().training!.asked!.note = 'softly';
        training.sendAsked();
        api.takeAsked();
        const played = await api.shoot(shot);
        expect(tried).toMatchObject({ ok: true, truncated: false });
        expect(played).toEqual({ ok: true, ...(tried as { results: object[] }).results[0] });
        expect(api.getState()).toMatchObject({ state: { balls: (played as { balls: object[] }).balls } });
        api.restore();
        expect(places()).toEqual(layout);

        // what was played is told, also a shot of the user taken back later; other shots are tried from the same balls
        const start = controller.getGame().getCueBall().getPosition();
        controller.getGameState().spinPower.setPower(-0.5, 0.25);
        controller.shotFired({ speed: start.createVectorTo(Point.create(28.6, 40)).normalize(0.2 * controller.getGame().getPhysics().getSetting('maxShotPower')) });
        roll();
        const after = placedNow();
        training.undo();
        const { shots } = api.shots() as { shots: PlayedShot[] };
        expect(shots).toMatchObject([
            { number: 1, by: 'claude', asked: { ball: null, pocket: null, through: [], note: 'softly' }, before: balls, ...(tried as { results: object[] }).results[0] },
            { number: 2, by: 'user', game: '8ball', before: balls, spin: { forward: -0.5, side: 0.25 }, balls: after },
        ]);
        expect(shots[1].asked).toBeUndefined();
        expect(shots[1].power).toBeCloseTo(20);
        await api.set({ balls: [balls[0]] });
        const alone = places();
        const again = api.simulate([shots[1]], 2) as { results: RolledShot[] };
        expect(again.results[0].course).toEqual(shots[1].course);
        again.results[0].balls.forEach(({ x, y }, i) => {
            expect(x).toBeCloseTo(after[i].x, 6);
            expect(y).toBeCloseTo(after[i].y, 6);
        });
        expect(places()).toEqual(alone);
        expect(api.shots({ last: 1 })).toEqual({ ok: true, shots: [shots[1]] });
        expect(api.simulate([shot], 9)).toMatchObject({ ok: false });
        training.undo();

        // one change of the layout, to be taken back as any other
        await api.set({ balls: [balls[0]] });
        training.undo();
        expect(places()).toEqual(layout);
        expect(state().canUndo).toBe(false);

        // nothing changes when it is wrong
        for (const [wrong, why] of [
            [[balls[1]], 'cue ball'], [[balls[0], balls[0]], 'twice'], [[...balls, { ball: 3, x: 28, y: 41 }], 'lie on each other'],
            [[{ ...balls[0], x: 4.5 }], 'cushions'], [[balls[0], { ball: 16, x: 20, y: 20 }], 'no ball 16'],
        ] as const) {
            expect(await api.set({ balls: [...wrong] })).toEqual({ ok: false, error: expect.stringContaining(why) });
        }
        shoot();
        expect(await api.shoot(shot)).toMatchObject({ ok: false });
        roll();

        expect(opened).toEqual([]);
        expect(await api.set({ game: '9ball', balls: [balls[0], { ball: 9, x: 20, y: 20 }] })).toMatchObject({ ok: true, state: { game: '9ball' } });
        expect(opened).toEqual([{ game: '9ball' }]);
        controller.showWelcome();
        expect(api.getState()).toMatchObject({ ok: false });
    });

    it('all of a shot is told in its order: the kick, the bank, the pocket (SNKR-233)', async () => {
        const { controller, places, id } = await train();
        const api = new TrainingApi(controller, async () => true, async () => true);
        await api.set({ balls: [{ ball: 'white', x: 27.158146, y: 63.690335 }, { ball: 15, x: 20.373513, y: 49.200036 }, { ball: 11, x: 7.812861, y: 14.835178 }] });
        const before = places();
        const { results } = api.simulate([{ aimAt: { x: 20.590725, y: 103.147465 }, power: 45, spin: { forward: 0.4, side: 0 } }]) as { results: RolledShot[] };
        expect(results[0].events).toEqual([
            { type: 'cushion', ball: 'white', side: 'y1' },
            { type: 'hit', balls: ['white', '11'] },
            { type: 'cushion', ball: 'white', side: 'x0' },
            { type: 'cushion', ball: 'white', side: 'y0' },
            { type: 'hit', balls: ['white', '11'] },
            { type: 'cushion', ball: '11', side: 'y0' },
            { type: 'pot', ball: '11', pocket: 'lt' },
        ]);
        expect(places()[id(11)]).toEqual(before[id(11)]);
    });

    it('the shots tried for the one the user has asked for are shown on the table, as in a match (SNKR-233)', async () => {
        const { controller, training, lie } = await train();
        lie(3, 28, 40);
        const { spinPower } = controller.getGameState();
        spinPower.setPower(0.5, 0);
        const api = new TrainingApi(controller, async () => true, async () => true);
        const cue = controller.getGame().getCueBall().getPosition();
        const shots = [{ aimAt: { x: 28, y: 40 }, power: 30, spin: { forward: -0.4, side: 0 } }];
        const later = () => new Promise(resolve => setTimeout(resolve, 60));
        const isShown = async (what: string): Promise<boolean> => {
            await later();
            painted.length = 0;
            await later();
            nextFrame();
            return painted.includes(what);
        };

        // the user plays: nothing moves on the table
        expect(api.simulate(shots)).toMatchObject({ ok: true });
        expect(await isShown('paintThought')).toBe(false);

        training.ask(true);
        training.sendAsked();
        api.takeAsked();
        await later();
        api.simulate(shots);
        expect(await isShown('paintThought')).toBe(true);
        expect(spinPower.getForwardSpinPower()).toBeCloseTo(-0.4);
        expect(controller.getGame().getCueBall().getPosition()).toEqual(cue);

        // only the cue, without the ways of the balls
        trainingDisplay.thinking = 'off';
        expect(await isShown('paintThought')).toBe(false);
        expect(await isShown('paintCanvas') || await isShown('invalidateCanvasSize') || await isShown('paintWait')).toBe(true);
        trainingDisplay.thinking = 'lines';
        expect(await isShown('paintThought')).toBe(true);

        // given up: as it was
        training.ask(false);
        expect(await isShown('paintThought')).toBe(false);
        expect(spinPower.getForwardSpinPower()).toBeCloseTo(0.5);
    });

    it('goes on after the page is loaded again: the balls, the history, the shots to be replayed (SNKR-231)', async () => {
        const first = await train();
        first.lie(8, 28, 40);
        first.lie(3, 12, 80);
        const layout = first.places();
        await Promise.resolve();
        first.shoot();
        // the page loaded again while the balls roll: as before the shot
        await Promise.resolve();
        const middle = await train();
        expect(middle.places().filter(Boolean).sort()).toEqual(layout.filter(Boolean).sort());
        expect(middle.state()).toMatchObject({ canUndo: true, canReplay: false });

        first.roll();
        await Promise.resolve();
        const after = first.places();
        const again = await train();
        // the balls are racked in another order every time: the same numbers lie in the same places
        [0, 3, 8].forEach(number => expect(again.places()[again.id(number)]).toEqual(after[first.id(number)]));
        expect(again.state()).toMatchObject({ canUndo: true, canRestore: true, canReplay: true, canRedo: false });
        expect(again.training.shots()).toEqual(first.training.shots());
        again.training.undo();
        [0, 3, 8].forEach(number => expect(again.places()[again.id(number)]).toEqual(layout[first.id(number)]));
        again.training.redo();
        again.training.restore();
        [0, 3, 8].forEach(number => expect(again.places()[again.id(number)]).toEqual(layout[first.id(number)]));

        // another table, a broken save and a training left begin anew
        await Promise.resolve();
        expect((await train('9ball')).state()).toMatchObject({ canUndo: false });
        await Promise.resolve();
        localStorage.setItem('snookr.training', localStorage.getItem('snookr.training')!.replace(/"places":\[\{/, '"places":[{"x":null},{'));
        expect((await train('9ball')).state().canUndo).toBe(false);
        const left = await train();
        left.lie(5, 20, 20);
        await Promise.resolve();
        left.controller.showWelcome();
        await Promise.resolve();
        expect(localStorage.getItem('snookr.training')).toBeNull();
    });

    it('keeps the snooker balls too', async () => {
        const first = await train('regular', 15, 'full');
        const black = first.balls().findIndex(ball => ball.getBallType() === 'black');
        expect(first.training.put(black, Point.create(20, 30))).toBe(true);
        await Promise.resolve();
        expect((await train('regular', 15, 'full')).places()).toEqual(first.places());
    });

    it('the user points at a shot for Claude with clicks, Claude takes it once; it draws on the table till the balls lie another way (SNKR-233)', async () => {
        const { controller, id, lie, shoot, roll, training, state } = await train();
        const api = new TrainingApi(controller, async () => true, async () => true);
        lie(5, 28, 40);
        lie(3, 30.6, 40);
        lie(8, 10, 70);
        const at = (number: number) => controller.getGame().getBallSet().map(ball => ball)[id(number)].getPosition();
        const pocket = controller.getGame().getTablePots().getPots()[2].getCenter();
        expect(api.takeAsked()).toEqual({ ok: true, asked: null });
        expect(state().claudeListens).toBe(true);

        training.ask(true);
        expect(training.hand()).toBe('points');
        // nothing pointed at: Claude picks the shot; the table is not the user's till it is played or given up
        expect(controller.isHumanAtTable()).toBe(true);
        state().claudeListens = false;
        training.sendAsked();
        expect(controller.isHumanAtTable()).toBe(false);
        // nobody has it yet
        expect(training.isClaudeThinking()).toBe(false);
        expect(api.takeAsked()).toEqual({ ok: true, asked: { ball: null, pocket: null, through: [], note: null } });
        expect(training.isClaudeThinking()).toBe(true);
        expect(controller.isHumanAtTable()).toBe(false);
        training.ask(false);
        expect(controller.isHumanAtTable()).toBe(true);
        training.ask(true);
        // the nearer one of two balls next to each other; the cue ball is not picked
        const lay = JSON.stringify(at(5));
        [at(0), at(5), at(3), at(8), pocket].forEach(point => training.grab(point));
        training.drag(Point.create(20, 20));
        training.release();
        expect(JSON.stringify(at(5))).toBe(lay);
        expect(state().asked).toMatchObject({ ball: id(5), through: [id(3), id(8)], pocket: 2 });
        training.grab(at(8));
        // what is pointed at is seen before it is sent, but it is not to be played yet
        expect(api.getState()).toMatchObject({ state: { asked: { ball: '5', through: ['3'], pocket: { id: 2 } } } });
        expect(api.takeAsked()).toEqual({ ok: true, asked: null });
        state().asked!.note = ' off two cushions\n';
        training.sendAsked();
        expect(training.hand()).toBeNull();
        expect(api.takeAsked()).toMatchObject({ ok: true, asked: { ball: '5', through: ['3'], note: 'off two cushions' } });
        expect(api.takeAsked()).toEqual({ ok: true, asked: null });
        expect(state().asked!.stage).toBe('taken');
        // the first ball taken back: the next one is to be potted
        training.ask(true);
        [at(5), at(3), at(5)].forEach(point => training.grab(point));
        expect(state().asked).toMatchObject({ ball: id(3), through: [] });
        shoot();
        roll();
        expect(state().asked).toBeNull();

        const pen = vi.spyOn(controller, 'showPen');
        const { x, y } = { x: at(8).getX(), y: at(8).getY() };
        expect(api.draw({ tags: ['8', `x ${x},${y}`, '77'] })).toEqual({ ok: true, problems: [expect.stringContaining('77')] });
        const [ring, cross] = pen.mock.lastCall![0].map(({ shape }) => shape);
        expect(ring).toMatchObject({ kind: 'ball', ball: { x, y } });
        expect(cross).toMatchObject({ kind: 'spot', at: { x: expect.closeTo(x, 2), y: expect.closeTo(y, 2) } });
        expect(api.draw({ tags: ['8] [6'] })).toMatchObject({ ok: false });
        lie(8, 12, 60);
        expect(pen).toHaveBeenLastCalledWith([]);
    });

    it('the shots since the beginning are played again one after another, then the table is as it was', async () => {
        const { controller, places, lie, shoot, roll, training, state } = await train();
        lie(1, 28.7, 40);
        shoot();
        roll();
        training.restore();
        expect(state().canReplay).toBe(false);
        controller.replayTraining();
        expect(controller.getGameState().trial).toBe('free');

        const seen = [places()];
        shoot();
        roll();
        seen.push(places());
        lie(5, 20, 70);
        seen.push(places());
        // a shot taken back is not played again, unless it is done again
        shoot();
        roll();
        const last = places();
        training.undo();
        shoot();
        roll();
        training.undo();
        training.redo();
        expect(places()).toEqual(last);
        lie(8, 40, 20);
        const now = places();
        const history = vi.fn();
        controller.onTrainingShot(history);
        controller.getGameState().spinPower.setPower(0.5, 0);

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            controller.replayTraining();
            expect(controller.getGameState()).toMatchObject({ trial: 'again', training: { replay: { shot: 1, of: 2 } } });
            expect(controller.isHumanAtTable()).toBe(false);
            expect(places()).toEqual(seen[0]);
            vi.advanceTimersByTime(1000);
            nextFrame();
            // from the first one again
            controller.replayTraining();
            expect(places()).toEqual(seen[0]);
            expect(state().replay).toEqual({ shot: 1, of: 2 });
            vi.advanceTimersByTime(1000);
            roll();
            expect(places()).toEqual(seen[1]);
            vi.advanceTimersByTime(1200);
            expect(state().replay).toEqual({ shot: 2, of: 2 });
            expect(places()).toEqual(seen[2]);
            vi.advanceTimersByTime(1000);
            roll();
            // the cue ball potted is put back only when the shot is really played
            expect(places().slice(1)).toEqual(last.slice(1));
            // the balls stay till the replay is closed (SNKR-239)
            vi.advanceTimersByTime(60_000);
            expect(places().slice(1)).toEqual(last.slice(1));
            expect(state().replay).toEqual({ shot: 2, of: 2 });
            controller.replayTraining();
            expect(places()).toEqual(seen[0]);
            // to the next shot and back, there is none before the first one
            controller.stepReplay(1);
            expect(state().replay).toEqual({ shot: 2, of: 2 });
            expect(places()).toEqual(seen[2]);
            controller.stepReplay(1);
            controller.stepReplay(-1);
            controller.stepReplay(-1);
            expect(state().replay).toEqual({ shot: 1, of: 2 });
            // paused: neither the cue, nor the balls, nor the next shot goes on
            controller.pauseReplay(true);
            vi.advanceTimersByTime(5000);
            expect(controller.getGameState().currentGameState.playing).toBe(false);
            controller.pauseReplay(false);
            vi.advanceTimersByTime(100);
            nextFrame();
            controller.pauseReplay(true);
            const middle = places();
            nextFrame();
            nextFrame();
            expect(places()).toEqual(middle);
            controller.pauseReplay(false);
            roll();
            expect(places()).toEqual(seen[1]);
            controller.pauseReplay(true);
            vi.advanceTimersByTime(5000);
            expect(state().replay).toEqual({ shot: 1, of: 2 });
            controller.pauseReplay(false);
            vi.advanceTimersByTime(100);
            expect(state().replay).toEqual({ shot: 2, of: 2 });
            controller.pauseReplay(true);
            controller.endTrial();
            controller.pauseReplay(true);
            expect(controller.getGameState().shotReplayPaused).toBe(false);
            expect(controller.getGameState()).toMatchObject({ trial: 'free', training: { replay: null, canUndo: true, canReplay: true } });
            expect(places()).toEqual(now);
            expect(controller.getGameState().spinPower.getForwardSpinPower()).toBe(0.5);

            // ended in the middle of a shot
            controller.replayTraining();
            vi.advanceTimersByTime(1000);
            nextFrame();
            controller.endTrial();
            vi.advanceTimersByTime(5000);
            nextFrame();
            expect(places()).toEqual(now);
            expect(controller.getGameState()).toMatchObject({ trial: 'free', currentGameState: { playing: false, shooting: true } });
            expect(history).not.toHaveBeenCalled();
            training.undo();
            expect(places()).toEqual(last);
        } finally {
            vi.useRealTimers();
        }
    });

    it('is left after the question, as a match is', async () => {
        const { controller, shoot, roll } = await train();
        const { ui } = texts();
        const left = controller.confirmLeave();
        expect(controller.getGameState().choice).toMatchObject({ title: ui.training.leaveTitle, options: [ui.backToMenu, ui.training.stay] });
        controller.choose(1);
        expect(await left).toBe(false);
        expect(controller.getGameState().currentGameState.shooting).toBe(true);
        shoot();
        roll();
        const again = controller.confirmLeave();
        controller.choose(0);
        expect(await again).toBe(true);
    });

    it('the table cleared while the balls roll: the shot is taken back first; no ball is put among the rolling ones', async () => {
        const { controller, places, id, lie, shoot, training, state } = await train();
        lie(0, 28, 60);
        lie(1, 28.7, 40);
        const before = places();
        shoot();
        nextFrame();
        nextFrame();
        expect(training.put(id(5), Point.create(20, 20))).toBe(false);
        training.clear();
        expect(places().filter(Boolean)).toEqual([[28, 60]]);
        expect(controller.getGameState().currentGameState.playing).toBe(false);
        training.undo();
        expect(places()).toEqual(before);
        expect(state().canUndo).toBe(true);
    });

    it('the cue ball comes back from a pocket to where it was struck', async () => {
        const { controller, lie, roll } = await train();
        const cueBall = controller.getGame().getCueBall();
        // a corner (the side pockets go first), the ball straight in front of it
        const pocket = controller.getGame().getTablePots().getPots()[2].getCenter();
        const from = Point.create(pocket.getX() + (pocket.getX() < 28 ? 8 : -8), pocket.getY() + (pocket.getY() < 50 ? 8 : -8));
        lie(0, from.getX(), from.getY());
        const potted = vi.spyOn(cueBall, 'setPotted');
        controller.shotFired({ speed: cueBall.getPosition().createVectorTo(pocket).normalize(1.5) });
        roll();
        expect(potted).toHaveBeenCalledWith(false);
        expect(cueBall.getPosition()).toEqual(from);
    });

    it('is left for a match, with the rules again', async () => {
        const { controller, told } = await train('regular', 6, '12');
        expect(controller.getGameState().training!.off).toHaveLength(12);
        await controller.startMatch('9ball', ['A', 'B'], 5, 15, '9', '', false, [CLAUDE, CLAUDE]);
        expect(controller.getGameState()).toMatchObject({ trial: null, training: null });
        expect(told).toHaveLength(1);
        await controller.startTraining('9ball', 15, '9');
        controller.showWelcome();
        expect(controller.getGameState()).toMatchObject({ game: null, trial: null, training: null });
    });
});

describe('the table of a record (SNKR-195)', () => {
    it('makes the balls go as in the match also when the table of the game is another one now', async () => {
        const { controller, place, shoot } = await setup();
        const recorded = controller.tableShape();
        const play = (): string => {
            place(1);
            shoot();
            const seen: unknown[] = [];
            while (controller.getGameState().currentGameState.playing && seen.length < 5000) {
                nextFrame();
                seen.push(controller.getGame().getBallSet().map(ball => [ball.getPosition().getX(), ball.getPosition().getY(), ball.isPotted()]));
            }
            return JSON.stringify(seen);
        };
        const match = play();

        const now: TableShape = {
            ...recorded,
            boundary: recorded.boundary.map(([x, y, d]) => [x, y + 0.7, d]),
            cushionNose: recorded.cushionNose + 0.1,
            balls: { cue: recorded.balls.cue * 1.05, object: recorded.balls.object * 0.95 },
        };
        controller.useTable(now);
        expect(play()).not.toBe(match);
        const leave = controller.useTable(recorded);
        expect(play()).toBe(match);
        leave();
        expect(controller.tableShape()).toEqual(now);
    });
});

describe('the last shot played again in the match (SNKR-163)', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        displaySettings.replaySlowdown = 1;
    });
    afterEach(() => {
        vi.useRealTimers();
        displaySettings.replaySlowdown = 1;
    });

    const places = (controller: GameController): GameSnapshot['balls'] => controller.snapshot()!.balls;
    /** The balls each frame till they stop */
    const watchBalls = (controller: GameController): string[] => {
        const seen: string[] = [];
        while (controller.getGameState().currentGameState.playing && seen.length < 50_000) {
            nextFrame();
            seen.push(JSON.stringify(controller.getGame().getBallSet().map(ball => [ball.getPosition().getX(), ball.getPosition().getY(), ball.isPotted()])));
        }
        return seen;
    };

    it('goes the very same way and counts for nothing; then the match stands as before, the spin too', async () => {
        const { controller, results, place, shoot } = await setup();
        place(1);
        expect(controller.getGameState().canReplayShot).toBe(false);
        controller.getGameState().spinPower.setPower(-0.5, 0.25);
        shoot();
        const live = watchBalls(controller);
        const before = controller.snapshot()!;
        controller.getGameState().spinPower.setPower(0.5, -0.5);
        const told: unknown[] = [];
        controller.onPosition(snapshot => told.push(snapshot));
        controller.onShotFired(shot => told.push(shot));
        controller.onShotCompleted(shot => told.push(shot));

        controller.replayLastShot();
        expect(controller.getGameState()).toMatchObject({ trial: 'again', currentGameState: { playing: false } });
        expect(controller.isHumanAtTable()).toBe(false);
        vi.advanceTimersByTime(1000);
        expect(watchBalls(controller)).toEqual(live);
        expect(controller.getGameState().trial).toBe('again');
        // the balls stay till the replay is closed (SNKR-239)
        vi.advanceTimersByTime(60_000);
        expect(controller.getGameState().trial).toBe('again');
        controller.endTrial();

        expect(controller.getGameState().trial).toBeNull();
        expect(controller.snapshot()).toEqual(before);
        expect(controller.getGameState().spinPower.getForwardSpinPower()).toBeCloseTo(0.5);
        expect(controller.getGameState().spinPower.getSideSpinPower()).toBeCloseTo(-0.5);
        expect(told).toEqual([]);
        expect(results).toHaveLength(1);
        // as many times as they like
        expect(controller.getGameState().canReplayShot).toBe(true);
    });

    it.each([2, 4, 8, 12, 16] as const)('%i times slower the same way as many times longer; asked again it begins anew (SNKR-239)', async (slowdown) => {
        const { controller, place, shoot } = await setup();
        place(1);
        shoot();
        const live = watchBalls(controller);
        const before = places(controller);
        controller.replayLastShot();
        vi.advanceTimersByTime(1000);
        nextFrame();
        displaySettings.replaySlowdown = slowdown;
        controller.replayLastShot();
        expect(controller.getGameState().currentGameState.playing).toBe(false);
        vi.advanceTimersByTime(1000);
        const slow = watchBalls(controller);
        expect(slow.length / live.length / slowdown).toBeCloseTo(1, 1);
        expect(slow.at(-1)).toBe(live.at(-1));
        controller.endTrial();
        expect(places(controller)).toEqual(before);
    });

    it('stopped at any moment the match is back at once', async () => {
        const { controller, results, place, shoot, roll } = await setup();
        place(1);
        shoot();
        roll();
        const before = controller.snapshot()!;
        controller.replayLastShot();
        controller.endTrial();
        vi.advanceTimersByTime(5000);
        expect(controller.snapshot()).toEqual(before);

        controller.replayLastShot();
        vi.advanceTimersByTime(1000);
        nextFrame();
        controller.endTrial();
        nextFrame();
        vi.advanceTimersByTime(5000);
        expect(controller.snapshot()).toEqual(before);

        // the match goes on, with the rules
        shoot();
        roll();
        expect(results).toHaveLength(2);
    });

    it('not while the balls roll, and there is none after a shot taken back or a new frame', async () => {
        const { controller, place, shoot, roll } = await setup();
        place(1);
        shoot();
        controller.replayLastShot();
        expect(controller.getGameState().trial).toBeNull();
        roll();
        (controller as unknown as { undo(): void }).undo();
        expect(controller.getGameState().canReplayShot).toBe(false);
        shoot();
        roll();
        controller.resetGame();
        controller.replayLastShot();
        expect(controller.getGameState()).toMatchObject({ canReplayShot: false, trial: null });
    });

    it('after the end of the frame the next one of Claude against Claude waits for it', async () => {
        const { controller, place, shoot, roll } = await setup();
        place(1);
        shoot();
        roll();
        controller.gameCompleted(0);
        vi.advanceTimersByTime(7500);
        controller.replayLastShot();
        vi.advanceTimersByTime(1000);
        expect(controller.getGameState().currentGameState.playing).toBe(true);
        expect(controller.getGameState().frameOver).not.toBeNull();
        roll();
        controller.endTrial();
        expect(controller.getGameState()).toMatchObject({ trial: null, currentGameState: { playing: false, shooting: false } });
        expect(controller.getGameState().frameOver).not.toBeNull();
        vi.advanceTimersByTime(8000);
        expect(controller.getGameState().frameOver).toBeNull();
    });
});

describe('Claude held back from its next move (SNKR-153)', () => {
    it('the balls of the shot played already roll on', async () => {
        const { controller, results, place, shoot, roll } = await setup();
        place(1);
        shoot();
        nextFrame();
        controller.holdClaude(true);
        roll();
        expect(results).toHaveLength(1);
        expect(controller.getGameState().claudeHeld).toBe(true);
    });

    it('the clock of Claude waits, the one of a human runs', async () => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
        try {
            const controller = new GameController();
            await controller.startMatch('9ball', ['A', 'B'], 5, 15, '9', '', true, [CLAUDE, { kind: 'human' }]);
            const gameState = controller.getGameState();
            const wait = (seconds: number): number => {
                const start = gameState.shotClock!.remaining;
                for (let tick = 0; tick < 10 * seconds; tick++) {
                    now += 100;
                    vi.advanceTimersByTime(100);
                }
                return start - gameState.shotClock!.remaining;
            };
            gameState.currentPlayer = 0;
            expect(wait(2)).toBeCloseTo(2);
            controller.holdClaude(true);
            expect(wait(30)).toBeCloseTo(0);
            gameState.currentPlayer = 1;
            expect(controller.isHumanAtTable()).toBe(true);
            expect(wait(2)).toBeCloseTo(2);
            gameState.currentPlayer = 0;
            controller.holdClaude(false);
            expect(wait(1)).toBeCloseTo(1);
            // Claude lets the commentator end a sentence (SNKR-175)
            gameState.claudeListens = true;
            expect(wait(3)).toBeCloseTo(0);
            gameState.claudeListens = false;
            expect(wait(1)).toBeCloseTo(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('is over with a new match and on the welcome screen, and there is nobody to hold without Claude', async () => {
        const { controller, start } = await setup();
        controller.holdClaude(true);
        expect(controller.getGameState().claudeHeld).toBe(true);
        await start();
        expect(controller.getGameState().claudeHeld).toBe(false);
        controller.holdClaude(true);
        controller.showWelcome();
        expect(controller.getGameState().claudeHeld).toBe(false);
        await controller.startMatch('9ball', ['A', 'B'], 5, 15, '9', '', false, [{ kind: 'human' }, { kind: 'human' }]);
        controller.holdClaude(true);
        expect(controller.getGameState().claudeHeld).toBe(false);
    });
});
