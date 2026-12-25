import { describe, expect, it } from 'vitest';
import { LineArc } from '../math/LineArc';
import { LineSegment } from '../math/LineSegment';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { Game } from './Game';
import { Physics } from '../physics/Physics';
import {
    createPoolTable,
    createPoolTableInfo,
    EIGHT_BALL_RACK,
    ENGLISH_EIGHT_BALL_RACK,
    FIFTEEN_BALL_RACK,
    NINE_BALL_RACK,
    ONE_ON_SPOT_NINE_BALL_RACK,
    poolBalls,
    POOL_TABLE_SIZES,
    rackOrder,
    rackPlaces,
    railAt,
    railLines,
    TEN_BALL_RACK,
    withBreakBox,
    withBreakEnds,
} from './poolTable';
import type { PoolLayout, PoolTable, PoolTableSize } from './poolTable';
import { ShotRecorder } from '../rules';
import { TableBoundary } from '../physics/TableBoundary';
import { TableBoundaryPoint } from '../physics/TableBoundaryPoint';
import { TablePot } from '../physics/TablePot';
import { TablePots } from '../physics/TablePots';
import { Vector } from '../math/Vector';

const INCH = 25.4 / 26.25;

function boundaryOf(table: PoolTable): TableBoundary {
    return new TableBoundary(table.boundaryPoints.map(({ position, d }) => new TableBoundaryPoint(position.x, position.y, d)));
}

function gameOn(size: PoolTableSize): Game {
    const table = createPoolTable(size);
    const game = new Game()
        .setTableSize(table.width, table.length)
        .setTableBoundaryPoints(boundaryOf(table).getBoundaryPoints())
        .setTablePots(table.pots.map(pot => new TablePot(pot.center.x, pot.center.y, pot.radius)))
        .setBallSet(new TableBallSet(poolBalls(table, FIFTEEN_BALL_RACK).map(ball => new TableBall(ball.radius, ball.type, Point.create(ball.position.x, ball.position.y), ball.number ?? null))));
    game.getTable().setPoolLayout(table.layout);
    return game;
}

/**
 * Rolls a single ball until it stops or drops; the pocket it dropped into, or null.
 */
function roll(table: PoolTable, from: Point, speed: Vector): number | null {
    const ball = TableBall.create(table.layout.objectBallRadius, 'pool', from, 1).setSpeed(speed);
    const balls = new TableBallSet([ball]);
    const physics = new Physics(boundaryOf(table), new TablePots(table.pots.map(pot => new TablePot(pot.center.x, pot.center.y, pot.radius))), {});
    const shotData = new ShotRecorder();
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

        // IHPA 3(a), (c)-(e): 2540 × 1260 mm, balls 57.15 mm, the foot spot and the head string 635 mm from the end cushions
        const heyball = createPoolTable('9h').layout;
        expect((heyball.y1 - heyball.y0) * 26.25).toBeCloseTo(2540);
        expect((heyball.x1 - heyball.x0) * 26.25).toBeCloseTo(1260);
        expect(2 * heyball.objectBallRadius * 26.25).toBeCloseTo(57.15);
        expect((heyball.footSpot.getY() - heyball.y0) * 26.25).toBeCloseTo(635);
        expect((heyball.y1 - heyball.headStringY) * 26.25).toBeCloseTo(635);

        const english = createPoolTable('7e');
        expect(english.english).toBe(true);
        expect(english.layout.cueBallRadius).toBeLessThan(english.layout.objectBallRadius);
    });

    // no rules give the pockets of heyball (IHPA 2024, WPA Heyball 2025): the makers have 85 mm (corner) and 82-88 mm (side)
    it('open the side pockets of the heyball table by 87 mm between the rounded jaws (SNKR-132)', () => {
        const { layout, ...table } = createPoolTable('9h');
        const sideJaws = boundaryOf({ layout, ...table }).getBoundaryElements()
            .filter((element): element is LineArc => element instanceof LineArc)
            .filter(arc => arc.getCenter().getX() > layout.x1 && Math.abs(arc.getCenter().getY() - layout.centerSpot.getY()) < 10);
        expect(sideJaws).toHaveLength(2);
        const [one, other] = sideJaws;
        const opening = one.getCenter().getDistance(other.getCenter()) - one.getRadius() - other.getRadius();
        expect(opening * 26.25).toBeGreaterThan(86);
        expect(opening * 26.25).toBeLessThan(88);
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
        const onRail: Record<number, (segment: LineSegment) => boolean> = {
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
            expect(onRail[rail](element as LineSegment)).toBe(true);
            return [rail];
        });
        expect(found.sort()).toEqual([1, 2, 3, 4, 5, 6]);

        expect(info.railsNextTo(3)).toEqual([1, 2]);

        // the rails picked by a click when the rails are called (WPA 13.5), numbered as railOf numbers them
        const near = layout.objectBallRadius * 3;
        expect(railAt(layout, Point.create(layout.x0 + 1, layout.footSpot.getY()), near)).toBe(1);
        expect(railAt(layout, Point.create(layout.centerSpot.getX(), layout.y0 - 1), near)).toBe(2);
        expect(railAt(layout, Point.create(layout.x1 - 1, layout.footSpot.getY()), near)).toBe(3);
        expect(railAt(layout, Point.create(layout.x1 + 1, layout.headSpot.getY()), near)).toBe(4);
        expect(railAt(layout, Point.create(layout.centerSpot.getX(), layout.y1 + 1), near)).toBe(5);
        expect(railAt(layout, Point.create(layout.x0 - 1, layout.headSpot.getY()), near)).toBe(6);
        expect(railAt(layout, layout.centerSpot, near)).toBeNull();
        expect(railLines(layout)[2]).toEqual([Point.create(layout.x0, layout.y0), Point.create(layout.x1, layout.y0)]);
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

    // not WPA: the 1 on the foot spot (SNKR-122)
    it('9-ball with the 1 on the spot', () => {
        const spot = Point.create(20, 30);
        expect(rackOrder(ONE_ON_SPOT_NINE_BALL_RACK)[0]).toBe(1);
        expect(rackPlaces(ONE_ON_SPOT_NINE_BALL_RACK, spot, 1)[0]).toEqual(spot);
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

    // a rule of the tournaments: 18 inches wide, between the head string and the head cushion (SNKR-122)
    it('the break box', () => {
        const game = gameOn('9');
        const table = game.getTable();
        const layout = withBreakBox(table.getPoolLayout()!);
        table.setPoolLayout(layout);
        const r = layout.cueBallRadius;
        const at = (inches: number, y = layout.headStringY + 2) => Point.create(layout.centerSpot.getX() + inches * INCH, y);
        expect(table.isInZone(at(8.9), 'breakBox', r)).toBe(true);
        expect(table.isInZone(at(-9.1), 'breakBox', r)).toBe(false);
        expect(table.isInZone(at(-9.1), 'kitchen', r)).toBe(true);
        expect(table.isInZone(at(0, layout.headStringY - 1), 'breakBox', r)).toBe(false);

        game.getCueBall().setPosition(at(15));
        game.setCueBallZone('breakBox');
        expect(game.getCueBall().getPosition()).toEqual(layout.headSpot);
    });

    // IHPA 3(f), 6(a), (e): on the head string, from the points A and B 16 cm from the side cushions to the cushion
    it('the break area of heyball', () => {
        const game = gameOn('9h');
        const table = game.getTable();
        const layout = withBreakEnds(table.getPoolLayout()!);
        table.setPoolLayout(layout);
        const r = layout.cueBallRadius;
        const at = (mm: number, y = layout.headStringY + 0.1) => Point.create(layout.x0 + mm / 26.25, y);
        expect(table.isInZone(at(159), 'breakEnds', r)).toBe(true);
        expect(table.isInZone(at(1260 - 159), 'breakEnds', r)).toBe(true);
        expect(table.isInZone(at(161), 'breakEnds', r)).toBe(false);
        expect(table.isInZone(at(100, layout.headStringY - 0.1), 'breakEnds', r)).toBe(false);
        expect(table.isInZone(at(100, layout.headStringY + 2 * r), 'breakEnds', r)).toBe(false);

        game.setCueBallZone('breakEnds');
        expect(game.validateCueBallPosition(game.getCueBall().getPosition())).toBe(true);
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
        game.unpotBalls([ball]);
        expect(ball.getPosition()).toEqual(layout.footSpot);

        game.unpotBalls([other]);
        expect(other.getPosition().getX()).toBe(layout.footSpot.getX());
        expect(other.getPosition().getY()).toBeLessThan(layout.footSpot.getY());
        expect(other.getPosition().getDistance(ball.getPosition())).toBeLessThan(2 * layout.objectBallRadius + 0.03);
    });

    describe('14.1: racking the potted balls again (WPA 7.2, 7.8)', () => {
        /** Fourteen balls potted; the fifteenth and the cue ball where the test puts them */
        function afterFourteen(fifteenthAt: (layout: PoolLayout) => Point, cueBallAt: (layout: PoolLayout) => Point) {
            const game = gameOn('9').setPoolRack(FIFTEEN_BALL_RACK);
            const layout = game.getTable().getPoolLayout()!;
            const [fifteenth, ...potted] = game.getBallSet().only('pool').map(ball => ball);
            potted.forEach(ball => ball.setPotted());
            fifteenth.setPosition(fifteenthAt(layout));
            game.getCueBall().setPosition(cueBallAt(layout));
            const places = rackPlaces(FIFTEEN_BALL_RACK, layout.footSpot, layout.objectBallRadius);
            return { game, layout, fifteenth, potted, places, inHand: game.rerackPotted() };
        }
        const aside = (layout: PoolLayout) => Point.create(layout.x0 + 3, layout.centerSpot.getY());
        const kitchen = (layout: PoolLayout) => Point.create(layout.x0 + 3, layout.headStringY + 5);
        const inTheRack = (layout: PoolLayout) => layout.footSpot.translate(Vector.create(0, -3));

        // WPA 7.2: fourteen balls in the triangle without the apex ball
        it('the fourteen balls go into the rack without the apex', () => {
            const { layout, fifteenth, potted, places, inHand } = afterFourteen(aside, each => each.headSpot);
            expect(inHand).toBe(false);
            expect(potted.every(ball => !ball.isPotted())).toBe(true);
            expect(potted.map(ball => places.findIndex(place => place.getDistance(ball.getPosition()) < 1e-9)).sort((a, b) => a - b))
                .toEqual(Array.from({ length: 14 }, (_, index) => index + 1));
            expect(fifteenth.getPosition()).toEqual(aside(layout));
        });

        // WPA 7.8(a): the fifteenth ball potted with the fourteenth - all fifteen are racked
        it('all fifteen when the last one was potted too', () => {
            const { game, places } = afterFourteen(aside, layout => layout.headSpot);
            game.getBallSet().only('pool').forEach(ball => ball.setPotted());
            expect(game.rerackPotted()).toBe(false);
            expect(game.getBallSet().only('pool').map(ball => places.findIndex(place => place.getDistance(ball.getPosition()) < 1e-9)).sort((a, b) => a - b))
                .toEqual(Array.from({ length: 15 }, (_, index) => index));
        });

        // WPA 7.8(b): both in the way - all fifteen racked, the cue ball in hand above the head string
        it('both in the way', () => {
            const { fifteenth, places, inHand } = afterFourteen(layout => layout.footSpot, inTheRack);
            expect(inHand).toBe(true);
            expect(places.some(place => place.getDistance(fifteenth.getPosition()) < 1e-9)).toBe(true);
        });

        // WPA 7.8(c): only the object ball in the way - on the head spot, on the centre spot when the cue ball is there
        it('the fifteenth ball in the way', () => {
            const free = afterFourteen(layout => layout.footSpot, aside);
            expect(free.fifteenth.getPosition()).toEqual(free.layout.headSpot);
            expect(free.inHand).toBe(false);
            const blocked = afterFourteen(layout => layout.footSpot, layout => layout.headSpot);
            expect(blocked.fifteenth.getPosition()).toEqual(blocked.layout.centerSpot);
        });

        // WPA 7.8(d): only the cue ball in the way - in hand above the head string, or on the head spot when the
        // object ball is above the head string
        it('the cue ball in the way', () => {
            expect(afterFourteen(aside, inTheRack).inHand).toBe(true);
            const above = afterFourteen(kitchen, inTheRack);
            expect(above.inHand).toBe(false);
            expect(above.game.getCueBall().getPosition()).toEqual(above.layout.headSpot);
        });
    });

    it('the cue ball comes back on the head spot', () => {
        const game = gameOn('9');
        game.getCueBall().setPosition(Point.create(10, 10));
        game.unpotBalls([game.getCueBall()]);
        expect(game.getCueBall().getPosition()).toEqual(game.getTable().getPoolLayout()!.headSpot);
    });
});
