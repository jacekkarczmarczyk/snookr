import { describe, expect, it } from 'vitest';
import { findHit, findPots } from './claudeShots.mjs';

/** A pool table 50 × 100 of the shape `state` gives, one pocket in the middle of the end y = 0; the balls of radius 1 */
function state(balls, turn = {}) {
    return {
        game: { name: '9ball' },
        notes: [[], []],
        balls: balls.map(([type, x, y, number], id) => ({ id, type, x, y, number, radius: 1, potted: false, legalFirst: type === 'on' })).map(ball => ({ ...ball, type: ball.type === 'white' ? 'white' : 'pool' })),
        table: {
            pool: { x0: 0, x1: 50, y0: 0, y1: 100, headStringY: 75 },
            pockets: [{ id: 0, x: 25, y: -1, along: 'left', across: 'top', mouth: { from: { x: 22, y: 0 }, to: { x: 28, y: 0 }, radius: 0.5 } }],
        },
        turn: { phase: 'aiming', inHandZone: null, callOptions: null, ...turn },
    };
}

describe('the quick shots of Claude (SNKR-104)', () => {
    it('finds a straight pot: the ghost two radii behind the ball, no cut', () => {
        const { pots } = findPots(state([['white', 25, 80], ['on', 25, 20, 1]]), 0);
        expect(pots).toHaveLength(1);
        expect(pots[0]).toMatchObject({ ball: 1, number: 1, pocket: 0, aim: { x: 25, y: 22 }, cut: 0 });
        expect(pots[0].power).toBeGreaterThan(6);
    });

    it('leaves out a pot with a ball on the way, and a ball not on', () => {
        expect(findPots(state([['white', 25, 80], ['on', 25, 20, 1], ['off', 25, 50, 2]]), 0).pots).toEqual([]);
        expect(findPots(state([['white', 25, 80], ['off', 25, 20, 2]]), 0).pots).toEqual([]);
    });

    it('puts the cue ball in hand in the zone (the kitchen), off the cushions', () => {
        const { pots } = findPots(state([['white', 25, 80], ['on', 25, 20, 1]], { phase: 'inHand', inHandZone: 'kitchen' }), 0);
        expect(pots[0].place.y).toBeGreaterThanOrEqual(75);
        expect(pots[0].place.x).toBeGreaterThan(2);
    });

    it('hits the ball on straight when clear, else off one cushion', () => {
        expect(findHit(state([['white', 25, 80], ['on', 25, 20, 1]]), 0).hit).toMatchObject({ ball: 1, aim: { x: 25, y: 20 }, cushions: 0 });
        const { hit } = findHit(state([['white', 25, 80], ['on', 25, 20, 1], ['off', 25, 50, 2]]), 0);
        expect(hit).toMatchObject({ ball: 1, cushions: 1 });
        // the point on the line the centre of the cue ball rolls along at a long cushion
        expect([1, 49]).toContain(hit.aim.x);
    });

    it('says it works on a pool table only', () => {
        const snooker = { ...state([['white', 25, 80]]), table: { pool: null, pockets: [] } };
        expect(findPots(snooker, 0).error).toContain('pool table');
    });
});
