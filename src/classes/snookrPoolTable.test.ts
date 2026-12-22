import { describe, expect, it } from 'vitest';
import { LineSegment } from './LineSegment';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrGame } from './SnookrGame';
import { SnookrPhysics } from './SnookrPhysics';
import {
    createPoolTable,
    createPoolTableInfo,
    EIGHT_BALL_RACK,
    ENGLISH_EIGHT_BALL_RACK,
    FIFTEEN_BALL_RACK,
    NINE_BALL_RACK,
    poolBalls,
    POOL_TABLE_SIZES,
    rackOrder,
    rackPlaces,
    TEN_BALL_RACK,
} from './snookrPoolTable';
import type { PoolTable, PoolTableSize } from './snookrPoolTable';
import { SnookrShotData } from './SnookrShotData';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { SnookrTablePot } from './SnookrTablePot';
import { SnookrTablePots } from './SnookrTablePots';
import { Vector } from './Vector';

const INCH = 25.4 / 26.25;

function boundaryOf(table: PoolTable): SnookrTableBoundary {
    return new SnookrTableBoundary(table.boundaryPoints.map(({ position, d }) => new SnookrTableBoundaryPoint(position.x, position.y, d)));
}

function gameOn(size: PoolTableSize): SnookrGame {
    const table = createPoolTable(size);
    const game = new SnookrGame()
        .setTableSize(table.width, table.length)
        .setTableBoundaryPoints(boundaryOf(table).getBoundaryPoints())
        .setTablePots(table.pots.map(pot => new SnookrTablePot(pot.center.x, pot.center.y, pot.radius)))
        .setBallSet(new SnookrBallSet(poolBalls(table, FIFTEEN_BALL_RACK).map(ball => new SnookrBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y), ball.number ?? null))));
    game.getTable().setPoolLayout(table.layout);
    return game;
}

/**
 * Rolls a single ball until it stops or drops; the pocket it dropped into, or null.
 */
function roll(table: PoolTable, from: Point, speed: Vector): number | null {
    const ball = SnookrBall.create(table.layout.objectBallRadius, 'pool', from, 1).setSpeed(speed);
    const balls = new SnookrBallSet([ball]);
    const physics = new SnookrPhysics(boundaryOf(table), new SnookrTablePots(table.pots.map(pot => new SnookrTablePot(pot.center.x, pot.center.y, pot.radius))), {});
    const shotData = new SnookrShotData();
    for (let frame = 0; frame < 5000 && !balls.unpotted().allStopped(); frame++) {
        shotData.update(physics.recalculatePositions(balls, 1), balls.unpotted());
    }
    return shotData.getLog().getPocketOf(ball);
}

describe('pool tables', () => {
    // WPA Equipment Specifications: 9 ft 100 × 50 in, 7 ft 78 × 39 in, balls 2¼ in
    it('have the playing surface and the balls of their size', () => {
        const nine = createPoolTable('9');
        expect(nine.layout.y1 - nine.layout.y0).toBeCloseTo(100 * INCH);
        expect(nine.layout.x1 - nine.layout.x0).toBeCloseTo(50 * INCH);
        expect(nine.layout.objectBallRadius).toBeCloseTo(1.125 * INCH);

        const seven = createPoolTable('7');
        expect(seven.layout.y1 - seven.layout.y0).toBeCloseTo(78 * INCH);

        const english = createPoolTable('7e');
        expect(english.english).toBe(true);
        expect(english.layout.cueBallRadius).toBeLessThan(english.layout.objectBallRadius);
    });

    it('use the 28-point boundary and the six pockets of the table artwork', () => {
        POOL_TABLE_SIZES.forEach((size) => {
            const table = createPoolTable(size);
            expect(table.boundaryPoints).toHaveLength(28);
            expect(table.pots).toHaveLength(6);
        });
    });

    // WPA 2.1: the foot and head spots on the foot and head strings, a quarter of the length from the rails;
    // WEPF 2: the baulk line 1/5 of the length from the baulk cushion
    it('mark the spots and the strings', () => {
        const { layout } = createPoolTable('9');
        const length = layout.y1 - layout.y0;
        expect(layout.footSpot.getY() - layout.y0).toBeCloseTo(length / 4);
        expect(layout.y1 - layout.headSpot.getY()).toBeCloseTo(length / 4);
        expect(layout.headStringY).toBeCloseTo(layout.headSpot.getY());
        expect(layout.baulkY).toBeNull();

        const english = createPoolTable('7e').layout;
        expect(english.y1 - english.baulkY!).toBeCloseTo((english.y1 - english.y0) / 5);
        expect(english.cueBallHome.getY()).toBeGreaterThan(english.baulkY!);
    });

    it('pot balls in the corner and the side pockets, and keep them rolling along the cushion', () => {
        POOL_TABLE_SIZES.forEach((size) => {
            const table = createPoolTable(size);
            const { layout } = table;
            const centre = Point.create((layout.x0 + layout.x1) / 2, (layout.y0 + layout.y1) / 2);
            const toFootLeft = centre.createVectorTo(Point.create(layout.x0, layout.y0)).normalize(3);
            expect(roll(table, centre, toFootLeft)).toBe(3);
            expect(roll(table, centre, Vector.create(3, 0))).toBe(0);
            expect(roll(table, centre, Vector.create(-3, 0))).toBe(1);

            // a ball along the right cushion passes the side pocket (it may reach the foot corner)
            const alongCushion = Point.create(layout.x1 - layout.objectBallRadius - 0.01, layout.y1 - 10);
            expect(roll(table, alongCushion, Vector.create(0, -0.9))).not.toBe(0);
        });
    });

    it('tell the rails of the cushions, the rails next to the pockets and the foot pockets', () => {
        const table = createPoolTable('9');
        const boundary = boundaryOf(table);
        const info = createPoolTableInfo(table.layout, boundary.getBoundaryPoints());
        const { layout } = table;
        const railLines: Record<number, (segment: LineSegment) => boolean> = {
            1: s => s.getP1().getX() === layout.x0 && s.getP2().getX() === layout.x0 && s.getP1().getY() < layout.centerSpot.getY(),
            2: s => s.getP1().getY() === layout.y0 && s.getP2().getY() === layout.y0,
            3: s => s.getP1().getX() === layout.x1 && s.getP1().getY() < layout.centerSpot.getY(),
            4: s => s.getP1().getX() === layout.x1 && s.getP1().getY() > layout.centerSpot.getY(),
            5: s => s.getP1().getY() === layout.y1 && s.getP2().getY() === layout.y1,
            6: s => s.getP1().getX() === layout.x0 && s.getP1().getY() > layout.centerSpot.getY(),
        };
        const found = boundary.getBoundaryElements().flatMap((element, index) => {
            const rail = info.railOf(index);
            if (rail === null) {
                return [];
            }
            expect(element).toBeInstanceOf(LineSegment);
            expect(railLines[rail](element as LineSegment)).toBe(true);
            return [rail];
        });
        expect(found.sort()).toEqual([1, 2, 3, 4, 5, 6]);

        expect(info.railsNextTo(3)).toEqual([1, 2]);
        expect(info.footPockets).toEqual([3, 2]);
        expect(info.isLeftSide(Point.create(layout.x0 + 1, 50))).toBe(true);
        expect(info.along(Point.create(0, layout.y1))).toBe(0);
        expect(info.length).toBeCloseTo(100 * INCH);
    });
});

describe('racks', () => {
    const sequence = (...values: number[]) => {
        let index = 0;
        return () => values[index++ % values.length];
    };

    // WPA 4.2: the 8 the first ball below the apex (the middle of the third row), one ball of each group in the
    // two lower corners, the apex on the foot spot
    it('8-ball', () => {
        for (let attempt = 0; attempt < 20; attempt++) {
            const order = rackOrder(EIGHT_BALL_RACK);
            expect(order[4]).toBe(8);
            expect([order[10] < 8, order[14] < 8].sort()).toEqual([false, true]);
            expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 15 }, (_, index) => index + 1));
        }
        const spot = Point.create(20, 30);
        expect(rackPlaces(EIGHT_BALL_RACK, spot, 1)[0]).toEqual(spot);
    });

    // WEPF 5: the eight-ball on the eight-ball spot
    it('English 8-ball', () => {
        const spot = Point.create(20, 30);
        expect(rackPlaces(ENGLISH_EIGHT_BALL_RACK, spot, 1)[4]).toEqual(spot);
    });

    // WPA 5.2: the 1 at the apex towards the head, the 9 in the middle on the foot spot
    it('9-ball', () => {
        const order = rackOrder(NINE_BALL_RACK, sequence(0.3, 0.7, 0.1));
        expect(order).toHaveLength(9);
        expect(order[0]).toBe(1);
        expect(order[4]).toBe(9);
        const spot = Point.create(20, 30);
        const places = rackPlaces(NINE_BALL_RACK, spot, 1);
        expect(places[4]).toEqual(spot);
        // the apex towards the head (the big y)
        expect(places[0].getY()).toBeGreaterThan(spot.getY());
        expect(places[8].getY()).toBeLessThan(spot.getY());
    });

    // WPA 6.2: the 1 at the apex on the foot spot, the 10 in the middle
    it('10-ball', () => {
        const order = rackOrder(TEN_BALL_RACK);
        expect(order).toHaveLength(10);
        expect([order[0], order[4]]).toEqual([1, 10]);
    });

    it('balls of a rack do not overlap and the rack is tight', () => {
        const places = rackPlaces(FIFTEEN_BALL_RACK, Point.create(20, 30), 1);
        places.forEach((place, index) => places.slice(index + 1).forEach(other => expect(place.getDistance(other)).toBeGreaterThan(2)));
        expect(places[0].getDistance(places[1])).toBeLessThan(2.01);
    });

    it('is drawn again for a new frame', () => {
        const game = gameOn('9');
        game.setPoolRack(FIFTEEN_BALL_RACK);
        const where = () => game.getBallSet().only('pool').map(ball => ball.getInitialPosition().getY());
        const before = JSON.stringify(where());
        const changed = Array.from({ length: 5 }, () => (game.resetGame(), JSON.stringify(where()))).some(after => after !== before);
        expect(changed).toBe(true);
    });
});

describe('cue ball in hand and spotting', () => {
    // WPA 1.6 and the rules of the disciplines: in hand anywhere or above the head string
    it('zones of the cue ball', () => {
        const game = gameOn('9');
        const table = game.getTable();
        const layout = table.getPoolLayout()!;
        const r = layout.cueBallRadius;
        const kitchen = Point.create(layout.centerSpot.getX(), layout.headStringY + 2);
        const middle = layout.centerSpot.translate(Vector.create(5, 0));
        expect(table.isInZone(kitchen, 'kitchen', r)).toBe(true);
        expect(table.isInZone(middle, 'kitchen', r)).toBe(false);
        expect(table.isInZone(middle, 'anywhere', r)).toBe(true);
        expect(table.isInZone(Point.create(layout.x0 + r / 2, 40), 'anywhere', r)).toBe(false);

        game.setCueBallZone('kitchen');
        expect(game.validateCueBallPosition(middle)).toBe(false);
        game.setCueBallZone('anywhere');
        expect(game.validateCueBallPosition(middle)).toBe(true);
    });

    it('a cue ball outside of the zone goes to its home spot', () => {
        const game = gameOn('9');
        const layout = game.getTable().getPoolLayout()!;
        game.getCueBall().setPosition(layout.centerSpot);
        game.setCueBallZone('kitchen');
        expect(game.getCueBall().getPosition()).toEqual(layout.headSpot);
    });

    // WPA 1.6 / 8.1: after a scratch the cue ball is in hand (the pool rules leave it in the pocket)
    it('a potted cue ball in hand comes back into the zone', () => {
        const game = gameOn('9');
        const layout = game.getTable().getPoolLayout()!;
        game.getCueBall().setPotted();
        game.setCueBallZone('anywhere');
        expect(game.getCueBall().isPotted()).toBe(false);
        expect(game.getCueBall().getPosition()).toEqual(layout.headSpot);
    });

    // WPA 1.5: on the long string as close as possible to the foot spot, towards the foot rail
    it('spotted balls', () => {
        const game = gameOn('9');
        const layout = game.getTable().getPoolLayout()!;
        const [ball, other] = game.getBallSet().only('pool').map(ball => ball);
        game.getBallSet().only('pool').forEach(each => each.setPotted());
        game.unpotBalls(new SnookrBallSet([ball]));
        expect(ball.getPosition()).toEqual(layout.footSpot);

        game.unpotBalls(new SnookrBallSet([other]));
        expect(other.getPosition().getX()).toBe(layout.footSpot.getX());
        expect(other.getPosition().getY()).toBeLessThan(layout.footSpot.getY());
        expect(other.getPosition().getDistance(ball.getPosition())).toBeLessThan(2 * layout.objectBallRadius + 0.03);
    });

    it('the cue ball comes back on the head spot', () => {
        const game = gameOn('9');
        game.getCueBall().setPosition(Point.create(10, 10));
        game.unpotBalls(new SnookrBallSet([game.getCueBall()]));
        expect(game.getCueBall().getPosition()).toEqual(game.getTable().getPoolLayout()!.headSpot);
    });
});
