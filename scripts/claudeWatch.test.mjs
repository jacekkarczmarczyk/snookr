import { describe, expect, it } from 'vitest';
import { isSettled, silenceWatch, waitingEvent, watchFilter, withNumbers } from './claudeWatch.mjs';

const said = (player, kind = 'plan') => ({ seq: 1, type: 'said', message: { player, kind, text: 'x' } });
const shot = player => ({ seq: 2, type: 'shotCompleted', player, potted: [3], foul: false });
const turn = player => ({ seq: 3, type: 'turn', player, phase: 'aiming' });

describe('the events that wake the player (SNKR-125)', () => {
    it('leaves out the commentator, the own words, the start of a shot and the turns of the other player', () => {
        const filter = watchFilter(1);
        expect([said(null, 'commentary'), said(1), { type: 'shotStarted', player: 0 }, turn(0)].map(filter)).toEqual([null, null, null, null]);
        expect(filter(said(0))).toEqual(said(0));
    });

    it('gives the shot of the other player with the turn, once', () => {
        const filter = watchFilter(1);
        expect(filter(shot(0))).toBeNull();
        expect(filter(turn(1))).toEqual({ ...turn(1), lastShot: { seq: 2, player: 0, potted: [3], foul: false } });
        expect(filter(turn(1))).toEqual(turn(1));
    });

    it('gives the own shot at once, and not again with the turn', () => {
        const filter = watchFilter(1);
        expect(filter(shot(0))).toBeNull();
        expect(filter(shot(1))).toEqual(shot(1));
        expect(filter(turn(1))).toEqual(turn(1));
    });

    it('gives the ends of the frame and of the match, and everything without a player', () => {
        expect(watchFilter(1)({ type: 'frameOver', winner: 0 })).toEqual({ type: 'frameOver', winner: 0 });
        const filter = watchFilter(undefined);
        [said(null), shot(0), turn(0), { type: 'shotStarted', player: 0 }].forEach(event => expect(filter(event)).toEqual(event));
    });
});

describe('the turn that goes on (SNKR-137)', () => {
    const state = (phase, player, decider = null) => ({ turn: { phase, player }, players: [{ level: null }, { level: 'club' }], question: phase === 'question' ? { title: 'x', options: ['a'], decider } : null });

    it('is told to the player whose turn or question waits, to nobody else', () => {
        expect(waitingEvent(state('aiming', 1), 1)).toEqual({ type: 'turn', player: 1, phase: 'aiming', level: 'club', now: true });
        expect(waitingEvent(state('inHand', 1), 0)).toBeNull();
        expect(waitingEvent(state('rolling', 1), 1)).toBeNull();
        expect(waitingEvent(state('question', 0, 1), 1)).toMatchObject({ type: 'question', now: true });
        expect(waitingEvent(state('question', 1, null), 1)).toBeNull();
        expect(waitingEvent(undefined, 1)).toBeNull();
    });

    it('settles after the shot, with the next turn, the question of a player or the end of the match', () => {
        expect(isSettled([turn(1)])).toBe(false);
        expect(isSettled([turn(1), shot(1)])).toBe(false);
        expect(isSettled([shot(1), { type: 'question', question: { decider: null } }])).toBe(false);
        expect(isSettled([shot(1), { type: 'question', question: { decider: 0 } }])).toBe(true);
        expect(isSettled([shot(1), { type: 'frameOver' }, turn(0)])).toBe(true);
        expect(isSettled([shot(1), { type: 'matchOver', winner: 1 }])).toBe(true);
    });

    it('gives the numbers of the pool balls next to their ids', () => {
        const balls = [{ number: null }, { number: 4 }, { number: 1 }, { number: 9 }];
        expect(withNumbers({ ...shot(1), potted: [1, 0], firstTouched: 3 }, balls)).toMatchObject({ potted: [1, 0], pottedNumbers: [4, 'cue'], firstNumber: 9 });
        expect(withNumbers({ ...turn(1), lastShot: { player: 0, potted: [3], firstTouched: null } }, balls).lastShot).toMatchObject({ pottedNumbers: [9], firstNumber: null });
        // snooker: no numbers
        expect(withNumbers(shot(1), [{ number: null }])).toEqual(shot(1));
    });
});

describe('the silence that wakes the commentator (SNKR-157)', () => {
    // 28 characters: two seconds of the voice
    const words = 'x'.repeat(28);

    it('comes about the end of the words, now and then after a longer pause', () => {
        const short = silenceWatch(0, () => 0.5);
        short.said(words, 10000);
        expect([11000, 11800].map(short.isDue)).toEqual([false, true]);

        const long = silenceWatch(0, () => 0.1);
        long.said(words, 10000);
        expect([17000, 17600].map(long.isDue)).toEqual([false, true]);
    });

    it('waits for the end of the words that queue up', () => {
        const silence = silenceWatch(0, () => 0.5);
        silence.said(words, 10000);
        silence.said(words, 10500);
        expect([13000, 13800].map(silence.isDue)).toEqual([false, true]);
    });

    it('gives the time to answer a line', () => {
        const silence = silenceWatch(0, () => 0.5);
        silence.told(10000);
        expect([17000, 18000].map(silence.isDue)).toEqual([false, true]);
    });

    it('goes quiet after three lines in a row when nothing happens, till the next shot (SNKR-125)', () => {
        const silence = silenceWatch(0, () => 0.5);
        const due = [20000, 40000, 60000, 80000].map((at) => {
            const isDue = silence.isDue(at);
            if (isDue) {
                silence.told(at, true);
                silence.said(words, at + 1000);
            }
            return isDue;
        });
        expect(due).toEqual([true, true, true, false]);
        expect(silence.isDue(3_600_000)).toBe(false);
        silence.told(3_600_000);
        expect(silence.isDue(3_620_000)).toBe(true);
    });
});
