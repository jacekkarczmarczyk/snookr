// @vitest-environment happy-dom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PenShape } from '../drawing';
import { displaySettings } from './displaySettings';
import type { GameSnapshot, ShotResult } from './gameRecord';
import { GameController } from './GameController';
import type { PlanOnTable } from '../table/GameRenderer';
import type { Seat } from '../players/seats';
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
