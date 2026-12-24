// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameSnapshot, ShotResult } from './gameRecord';
import { SnookrController } from './SnookrController';
import type { Seat } from './seats';
import { Vector } from './Vector';

/** A class whose every method does nothing: no canvas, no sound, no mouse */
const { nothing } = vi.hoisted(() => ({
    nothing: () => class {
        constructor() {
            return new Proxy(this, { get: (_, key) => key === 'then' ? undefined : () => undefined });
        }
    },
}));

vi.mock('./SnookrRenderer', () => ({ SnookrRenderer: nothing() }));
vi.mock('./SnookrAudioPlayer', () => ({ SnookrAudioPlayer: nothing() }));
vi.mock('./SnookrTableController', () => ({ SnookrTableController: nothing() }));
vi.mock('./ResourceLoader', () => ({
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
});

async function setup() {
    const controller = new SnookrController();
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

describe('the game paused (SNKR-153)', () => {
    const balls = (controller: SnookrController) => controller.getGame().getBallSet().map(ball => [ball.getPosition().getX(), ball.getPosition().getY()]);

    it('the balls stand and roll on from there: the shot ends as without the pause', async () => {
        const plain = await setup();
        plain.place(1);
        plain.shoot();
        plain.roll();

        const { controller, results, id, place, shoot, roll } = await setup();
        place(1);
        shoot();
        for (let frame = 0; frame < 20; frame++) {
            nextFrame();
        }
        controller.setPaused(true);
        const stood = balls(controller);
        for (let frame = 0; frame < 500; frame++) {
            nextFrame();
        }
        expect(balls(controller)).toEqual(stood);
        expect(results).toHaveLength(0);

        controller.setPaused(false);
        roll();
        expect(balls(controller)).not.toEqual(stood);
        // the rack is shuffled, the ids differ: the balls on the table by their numbers
        const ends = ({ controller: game, id: idOf }: { controller: SnookrController; id: (number: number) => number }) => [0, 1, 9].map(number => balls(game)[idOf(number)]);
        expect(ends({ controller, id })).toEqual(ends(plain));
        expect(results[0].message).toBe(plain.results[0].message);
    });

    it('the clocks wait', async () => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
        try {
            const controller = new SnookrController();
            await controller.startMatch('9ball', ['A', 'B'], 5, 15, '9', '', true, [CLAUDE, CLAUDE]);
            const left = (): number => controller.getGameState().shotClock!.remaining;
            const wait = (seconds: number): void => {
                for (let tick = 0; tick < 10 * seconds; tick++) {
                    now += 100;
                    vi.advanceTimersByTime(100);
                }
            };
            const start = left();
            wait(2);
            expect(left()).toBeCloseTo(start - 2);
            controller.setPaused(true);
            wait(30);
            expect(left()).toBeCloseTo(start - 2);
            controller.setPaused(false);
            wait(1);
            expect(left()).toBeCloseTo(start - 3);
        } finally {
            vi.useRealTimers();
        }
    });

    it('is over with a new match and on the welcome screen, where there is nothing to pause', async () => {
        const { controller, start } = await setup();
        controller.setPaused(true);
        expect(controller.getGameState().paused).toBe(true);
        expect(controller.isHumanAtTable()).toBe(false);
        await start();
        expect(controller.getGameState().paused).toBe(false);
        controller.setPaused(true);
        controller.showWelcome();
        expect(controller.getGameState().paused).toBe(false);
        controller.setPaused(true);
        expect(controller.getGameState().paused).toBe(false);
    });
});
