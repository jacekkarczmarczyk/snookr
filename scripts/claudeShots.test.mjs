import { describe, expect, it } from 'vitest';
import { CUSHION_KEPT, HIT_MARGIN, KICK_MARGIN, ROLL, TRANSFER, findHit, findPots } from './claudeShots.mjs';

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

    it('offers the pot of a ball that stands in the jaws, in the mouth or behind it, and gives a hit of it a power (SNKR-108)', () => {
        for (const y of [0.8, 0, -0.3]) {
            const table = state([['white', 28, 30], ['on', 25.5, y, 1]]);
            const { pots } = findPots(table, 0);
            expect(pots).toHaveLength(1);
            expect(pots[0].cut).toBeLessThan(55);
            expect(pots[0].power).toBeGreaterThan(3);
            expect(findHit(table, 0).hit.power).toBeGreaterThan(3);
        }
        const inHand = findPots(state([['white', 25, 80], ['on', 25.5, 0, 1]], { phase: 'inHand', inHandZone: 'anywhere' }), 0).pots;
        expect(inHand).toHaveLength(1);
        expect(inHand[0].place.y).toBeGreaterThan(2);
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
        const { hit } = findHit(state([['white', 40, 90], ['on', 40, 30, 1], ['off', 40, 60, 2]]), 0);
        expect(hit).toMatchObject({ ball: 1, cushions: 1 });
        // the point on the line the centre of the cue ball rolls along at a long cushion
        expect([1, 49]).toContain(hit.aim.x);
    });

    it('gives the power of a pot by the law measured on physics v2 (SNKR-136), 15 % more for the hand', () => {
        // the least power that pots, measured: sqrt((objectD / (0.44 cos²θ) + cueD) / 0.35); the pot takes 1.15 of it
        for (const [balls, turn] of [
            [[['white', 25, 80], ['on', 25, 20, 1]], {}],
            [[['white', 10, 80], ['on', 30, 30, 1]], {}],
        ]) {
            const { pots } = findPots(state(balls, turn), 0);
            for (const pot of pots) {
                const least = Math.sqrt((pot.objectDiameters / (TRANSFER * Math.cos(pot.cut * Math.PI / 180) ** 2) + pot.cueDiameters) / ROLL);
                expect(pot.power).toBeCloseTo(1.15 * least, 1);
            }
        }
    });

    it('gives the power of a legal hit by the way to the ball and of the ball to the cushion, with a margin (WPA 3.3)', () => {
        // 30 diameters from the cue ball (the cue runs 29 to the contact); the ball runs to the cushion 9.5 diameters on
        // (y = 1 is the cushion for the centre of the ball), as the rule of a rail after the contact asks
        const { hit } = findHit(state([['white', 25, 80], ['on', 25, 20, 1]]), 0);
        expect(hit.power).toBeCloseTo(HIT_MARGIN * Math.sqrt((29 + 9.5 / TRANSFER) / ROLL), 1);
    });

    it('takes the energy the cushion keeps (SNKR-136) in a hit off one cushion', () => {
        // the way to the cushion point and on to the ball: the power is sqrt(energy / ROLL) with energy = way to the
        // cushion + (way from it to the ball + 3 / 0.44) / keep
        const { hit } = findHit(state([['white', 40, 90], ['on', 40, 30, 1], ['off', 40, 60, 2]]), 0);
        const toCushion = Math.hypot(hit.aim.x - 40, hit.aim.y - 90) / 2;
        const toBall = Math.hypot(40 - hit.aim.x, 30 - hit.aim.y) / 2;
        expect(hit.power).toBeCloseTo(KICK_MARGIN * Math.sqrt((toCushion + (toBall + 3 / TRANSFER) / CUSHION_KEPT) / ROLL), 0);
    });

    it('says it works on a pool table only', () => {
        const snooker = { ...state([['white', 25, 80]]), table: { pool: null, pockets: [] } };
        expect(findPots(snooker, 0).error).toContain('pool table');
    });
});
