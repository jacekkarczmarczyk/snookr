// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HUMAN } from '../players/seats';
import { GameClocks } from './GameClocks';
import type { GameState } from './gameState';

let now = 0;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

function setUp() {
    const state = {
        shotClock: null, frameClock: null, currentGameState: { playing: false, shooting: true, settingCueBall: false }, choice: null, replay: null, trial: null,
        claudeListens: false, claudeHeld: false, claudeConnection: null, seats: [HUMAN, HUMAN], currentPlayer: 0,
    } as unknown as GameState;
    const heard: (number | 'up')[] = [];
    const clocks = new GameClocks(state, { frameTimeUp: () => undefined, shotTimeUp: () => heard.push('up'), shotTimeSignal: seconds => heard.push(seconds) });
    clocks.setMatchClock({ seconds: 30, extension: 30 });
    clocks.startShotClock(null);
    const wait = (seconds: number, step = 100): (number | 'up')[] => {
        for (let passed = 0; passed < 1000 * seconds; passed += step) {
            now += step;
            vi.advanceTimersByTime(100);
        }
        return heard.splice(0);
    };
    return { clocks, state, wait };
}

describe('the signals of the shot clock (SNKR-227)', () => {
    it('one with 10 seconds left, then one every second of the last five, each once', () => {
        const { state, wait } = setUp();
        expect(wait(19.5)).toEqual([]);
        expect(wait(1)).toEqual([10]);
        expect(wait(4)).toEqual([]);
        expect(wait(5)).toEqual([5, 4, 3, 2, 1]);
        state.currentGameState.shooting = false;
        expect(wait(3)).toEqual([]);
    });

    it('again after the extension; the end of the time is no signal', () => {
        const { clocks, state, wait } = setUp();
        expect(wait(27.5)).toEqual([10, 5, 4, 3]);
        clocks.extendShotClock();
        expect(wait(22)).toEqual([]);
        expect(wait(10.2)).toEqual([10, 5, 4, 3, 2, 1]);
        state.choice = {} as GameState['choice'];
        expect(wait(1)).toEqual([]);
        state.choice = null;
        expect([...new Set(wait(0.4))]).toEqual(['up']);
    });

    it('only the last of them when the page slept', () => {
        const { wait } = setUp();
        expect(wait(27.5, 27500)).toEqual([3]);
    });
});
