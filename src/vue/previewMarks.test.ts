import { describe, expect, it } from 'vitest';
import { Point } from '../classes/Point';
import { getPoolVariant, POOL_GAMES } from '../classes/snookrPoolGames';
import { createPoolTable, poolBalls } from '../classes/snookrPoolTable';
import { previewCueBall, previewMarks } from './previewMarks';

/** The marks of the game on its default table, as the welcome screen asks for them */
function marksOf(game: string, variantId = '') {
    const variant = getPoolVariant(game, variantId)!;
    const table = createPoolTable(variant.defaultTable);
    const balls = poolBalls(table, variant.rack).map(ball => ({ type: ball.type, number: ball.number ?? null, position: Point.create(ball.position.x, ball.position.y) }));
    const objectBalls = balls.filter(ball => ball.type === 'pool');
    const cueBall = previewCueBall(game, table.layout) ?? balls[0].position;
    return { table, objectBalls, marks: previewMarks(game, variant.id, { table: table.layout, cueBall, objectBalls }) };
}

// SNKR-128: the marks disappeared from the welcome screen when the games became playable
describe('marks of the games on the welcome screen', () => {
    // WPA 12.4: the pockets of the players are the two at the foot
    it('one pocket: the two foot pockets, each in its colour', () => {
        const { table, marks } = marksOf('onepocket');
        expect(marks!.pockets.map(({ pocket }) => table.pots[pocket].center.y < table.layout.y0)).toEqual([true, true]);
        expect(new Set(marks!.pockets.map(({ pocket }) => pocket)).size).toBe(2);
        expect(new Set(marks!.pockets.map(({ color }) => color)).size).toBe(2);
    });

    it('bank pool: a path off a long cushion to a ball touching the apex, with equal angles', () => {
        POOL_GAMES.bank.forEach(variant => {
            const { table, objectBalls, marks } = marksOf('bank', variant.id);
            const { path: [from, bounce, end], ghost } = marks!.bank!;
            const radius = table.layout.objectBallRadius;
            expect(end).toEqual(ghost);
            expect(bounce.getX()).toBeCloseTo(table.layout.x1 - radius);
            expect(Math.min(...objectBalls.map(ball => ball.position.getDistance(ghost)))).toBeCloseTo(2 * radius);
            // well away from the side pocket (the mouth is about 2.2 radii of a ball to each side of its middle)
            expect(bounce.getY() - table.layout.centerSpot.getY()).toBeGreaterThan(8 * radius);
            // WPA 13.3: the cue ball in hand above the head string
            expect(from.getY()).toBeGreaterThan(table.layout.headStringY);
            const slope = (point: Point) => Math.abs((point.getY() - bounce.getY()) / (point.getX() - bounce.getX()));
            expect(slope(from)).toBeCloseTo(slope(end));
        });
    });

    // WPA 6.7, 6.8: the 10 pocketed early is spotted; with the early ten it wins
    it('10-ball: the 10 comes back only without the early ten', () => {
        const { objectBalls, marks } = marksOf('10ball', 'wpa');
        expect(marks!.spottedTen!.ten).toEqual(objectBalls.find(ball => ball.number === 10)!.position);
        expect(marksOf('10ball', 'early').marks).toBeNull();
    });

    it('the other games have none', () => {
        ['8ball', '9ball', 'straight'].forEach(game => expect(marksOf(game).marks).toBeNull());
    });
});
