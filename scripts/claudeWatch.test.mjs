import { describe, expect, it } from 'vitest';
import { watchFilter } from './claudeWatch.mjs';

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
