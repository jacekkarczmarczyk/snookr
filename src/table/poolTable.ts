import { Point } from '../math/Point';
import type { GameConfig } from './GameLoader';
import type { PoolTableInfo } from '../rules';
import type { TableBoundaryPoint } from '../physics/TableBoundaryPoint';

/**
 * Pool tables. Units as in the snooker games (the snooker ball has a radius of 1, 52.5 mm, so a unit is 26.25 mm),
 * axes as there: x across the table, y along it; the foot cushion (the rack) is at the small y, the head cushion
 * (the kitchen, like the baulk in snooker) at the big y. The cushion noses are RAIL from the edge of the table and
 * the cushions CUSHION deep, like in the snooker configurations, so the same frame and artwork fit.
 */
export const POOL_TABLE_SIZES = ['9', '7', '7e', '9h'] as const;
export type PoolTableSize = typeof POOL_TABLE_SIZES[number];
export const DEFAULT_POOL_TABLE: PoolTableSize = '9';

const UNITS_PER_INCH = 25.4 / 26.25;
const RAIL = 4;
const CUSHION = 2;

interface PoolTableSpec {
    /** Playing surface between the cushion noses, inches */
    length: number;
    width: number;
    /** Ball radii, inches */
    objectBall: number;
    cueBall: number;
    /** Pocket mouths between the noses, inches */
    cornerMouth: number;
    sideMouth: number;
    /** Rounding of the jaws at the noses, inches */
    jaw: number;
    /** English table: baulk line instead of the head string */
    english: boolean;
}

/**
 * WPA 9 ft and 7 ft ("bar box") tables: 100 × 50 and 78 × 39 inches, balls 2¼", corner mouths 4½", side 5". The
 * English 7 ft table (approximate, the federations give ranges): 72 × 36 inches, object balls 2", cue ball 1⅞",
 * tight rounded pockets (corner 3½", side 3¾"). The heyball table: 2540 × 1260 mm, balls 57.15 mm (IHPA 3); the pockets
 * are in no rules (IHPA 2024, WPA Heyball 2025), so they are as the makers give them, about 85 mm at the corners (JOY, BOJUE)
 * and 82-88 mm at the sides (BOJUE), rounded as in snooker (SNKR-132). The roundings make the openings wider than the mouths.
 */
const SPECS: Record<PoolTableSize, PoolTableSpec> = {
    '9': { length: 100, width: 50, objectBall: 1.125, cueBall: 1.125, cornerMouth: 4.5, sideMouth: 5, jaw: 0.3, english: false },
    '7': { length: 78, width: 39, objectBall: 1.125, cueBall: 1.125, cornerMouth: 4.5, sideMouth: 5, jaw: 0.3, english: false },
    '7e': { length: 72, width: 36, objectBall: 1, cueBall: 0.9375, cornerMouth: 3.5, sideMouth: 3.75, jaw: 0.5, english: true },
    '9h': { length: 100, width: 1260 / 25.4, objectBall: 1.125, cueBall: 1.125, cornerMouth: 3.5, sideMouth: 3.08, jaw: 0.8, english: false },
};

/** Facing angles of the pocket jaws: corner 142°, side 103.5° (tilt of the facing from the normal of the cushion) */
const CORNER_FACING_TAN = Math.tan(52 * Math.PI / 180);
const SIDE_FACING_TAN = Math.tan(13.5 * Math.PI / 180);

export function isPoolTableSize(value: string): value is PoolTableSize {
    return (POOL_TABLE_SIZES as readonly string[]).includes(value);
}

/**
 * Lines and spots of a pool table (table units).
 */
export interface PoolLayout {
    /** The playing surface between the cushion noses */
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    footSpot: Point;
    headSpot: Point;
    centerSpot: Point;
    /** The head string (American tables): the kitchen is between it and the head cushion */
    headStringY: number;
    /** The baulk line (English tables, 1/5 of the length from the baulk cushion) */
    baulkY: number | null;
    /** The sides of the break box, when the rules break from it (tournaments of 9-ball and 10-ball); its front is the head string */
    breakBox: { x0: number; x1: number } | null;
    /** Heyball: the points A and B on the head string; the break is played from it between them and the side cushions */
    breakEnds: { x0: number; x1: number } | null;
    /** Where the cue ball is put when it comes back in hand */
    cueBallHome: Point;
    objectBallRadius: number;
    cueBallRadius: number;
}

export interface PoolTable {
    size: PoolTableSize;
    layout: PoolLayout;
    width: number;
    length: number;
    english: boolean;
    boundaryPoints: { position: { x: number; y: number }; d: number }[];
    pots: { center: { x: number; y: number }; radius: number }[];
}

/**
 * The boundary in the 28-point topology of the snooker configurations (tableArtwork): for every side pocket
 * nose, back of the jaw, the edge of the table; for every corner pocket nose, back of the jaw on both sides. Pockets
 * in the order of the configurations: the side pockets (right, left), the foot corners (right, left), the head
 * corners (right, left); "left" is the small x.
 */
export function createPoolTable(size: PoolTableSize): PoolTable {
    const spec = SPECS[size];
    const u = (inches: number): number => inches * UNITS_PER_INCH;
    const W = u(spec.width);
    const L = u(spec.length);
    const [x0, x1, y0, y1] = [RAIL, RAIL + W, RAIL, RAIL + L];
    const h = RAIL + L / 2;
    const c = CUSHION;
    const j = u(spec.jaw);
    const a = u(spec.cornerMouth) / Math.SQRT2;
    const ca = a - c * CORNER_FACING_TAN;
    const sm = u(spec.sideMouth) / 2;
    const sa = sm + c * SIDE_FACING_TAN;
    const edge = x1 + RAIL;

    const points: [number, number, number][] = [
        [0, h - sa, 0], [x0 - c, h - sa, 0], [x0, h - sm, j], [x0, y0 + a, j], [x0 - c, y0 + ca, 0],
        [x0 + ca, y0 - c, 0], [x0 + a, y0, j], [x1 - a, y0, j], [x1 - ca, y0 - c, 0],
        [x1 + c, y0 + ca, 0], [x1, y0 + a, j], [x1, h - sm, j], [x1 + c, h - sa, 0], [edge, h - sa, 0],
        [edge, h + sa, 0], [x1 + c, h + sa, 0], [x1, h + sm, j], [x1, y1 - a, j], [x1 + c, y1 - ca, 0],
        [x1 - ca, y1 + c, 0], [x1 - a, y1, j], [x0 + a, y1, j], [x0 + ca, y1 + c, 0],
        [x0 - c, y1 - ca, 0], [x0, y1 - a, j], [x0, h + sm, j], [x0 - c, h + sa, 0], [0, h + sa, 0],
    ];

    // Drop holes behind the mouths (as in the welcome screen preview), scaled with the mouth
    const cornerScale = spec.cornerMouth / 4.5;
    const sideScale = spec.sideMouth / 5;
    const cr = u(3 * cornerScale);
    const co = u(0.9 * cornerScale);
    const sr = u(2.6 * sideScale);
    const pots: [number, number, number][] = [
        [x1 + sr, h, sr], [x0 - sr, h, sr],
        [x1 + co, y0 - co, cr], [x0 - co, y0 - co, cr],
        [x1 + co, y1 + co, cr], [x0 - co, y1 + co, cr],
    ];

    const centerX = RAIL + W / 2;
    const headSpot = Point.create(centerX, y1 - L / 4);
    const baulkY = spec.english ? y1 - L / 5 : null;
    return {
        size,
        english: spec.english,
        width: W + 2 * RAIL,
        length: L + 2 * RAIL,
        layout: {
            x0, x1, y0, y1,
            footSpot: Point.create(centerX, y0 + L / 4),
            headSpot,
            centerSpot: Point.create(centerX, h),
            headStringY: y1 - L / 4,
            baulkY,
            breakBox: null,
            breakEnds: null,
            cueBallHome: baulkY === null ? headSpot : Point.create(centerX, (baulkY + y1) / 2),
            objectBallRadius: u(spec.objectBall),
            cueBallRadius: u(spec.cueBall),
        },
        boundaryPoints: points.map(([x, y, d]) => ({ position: { x, y }, d })),
        pots: pots.map(([x, y, radius]) => ({ center: { x, y }, radius })),
    };
}

/** Half of the width of the break box, inches: usually 18 inches wide (Billiards Digest; the WPA rules have no box) */
const BREAK_BOX_HALF_WIDTH = 9;

/** The layout with the break box: two lines from the head string to the head cushion, the same way from the long string */
export function withBreakBox(layout: PoolLayout): PoolLayout {
    const centerX = (layout.x0 + layout.x1) / 2;
    const half = BREAK_BOX_HALF_WIDTH * UNITS_PER_INCH;
    return { ...layout, breakBox: { x0: centerX - half, x1: centerX + half } };
}

/** IHPA 3(f), 6(a): the points A and B 16 cm from the ends of the head string */
const BREAK_ENDS_INCHES = 16 / 2.54;

/** The layout with the points A and B of heyball */
export function withBreakEnds(layout: PoolLayout): PoolLayout {
    const length = BREAK_ENDS_INCHES * UNITS_PER_INCH;
    return { ...layout, breakEnds: { x0: layout.x0 + length, x1: layout.x1 - length } };
}

/**
 * The cushions (rails) by the boundary point their segment starts at: 1 left of the foot half, 2 foot, 3 right of
 * the foot half, 4 right of the head half, 5 head, 6 left of the head half.
 */
const RAIL_SEGMENTS: Record<number, number> = { 2: 1, 6: 2, 10: 3, 16: 4, 20: 5, 24: 6 };
/** The rails next to the pockets (in the order of createPoolTable) */
const POCKET_RAILS = [[3, 4], [1, 6], [2, 3], [1, 2], [4, 5], [5, 6]];

/**
 * What the pool rules need to know about the table. The boundary elements are counted like TableBoundary
 * does: for every point the arc (when it is rounded), then the segment to the next point.
 */
export function createPoolTableInfo(layout: PoolLayout, boundaryPoints: TableBoundaryPoint[]): PoolTableInfo {
    const rails = new Map<number, number>();
    let element = 0;
    boundaryPoints.forEach((point, index) => {
        if (point.getD()) {
            element++;
        }
        if (RAIL_SEGMENTS[index] !== undefined) {
            rails.set(element, RAIL_SEGMENTS[index]);
        }
        element++;
    });
    const centerX = (layout.x0 + layout.x1) / 2;
    return {
        along: point => layout.y1 - point.getY(),
        length: layout.y1 - layout.y0,
        headString: layout.y1 - layout.headStringY,
        isLeftSide: point => point.getX() < centerX,
        railOf: index => rails.get(index) ?? null,
        railsNextTo: pocket => POCKET_RAILS[pocket] ?? [],
        footPockets: [3, 2],
    };
}

// ===================== Racks =====================

export type RackShape = 'triangle' | 'diamond';

export interface RackSpec {
    shape: RackShape;
    /** Rows of the triangle (5 for 15 balls, 4 for 10) */
    rows?: number;
    /** The ball on the foot spot: the apex (WPA 8-ball, 10-ball, 14.1) or the middle one (9-ball, English 8-ball) */
    anchor: 'apex' | 'middle';
    balls: number[];
    /** Balls on fixed places: index of the place → ball (places counted row by row from the apex) */
    fixed?: Record<number, number>;
    /** The two back corners: one ball of each group (1-7 and 9-15) */
    mixedCorners?: boolean;
}

/** Slight gap between the racked balls, as in withReds (the physics does not like touching balls) */
const RACK_GAP = 1.003;

function rowLengths(spec: RackSpec): number[] {
    if (spec.shape === 'diamond') {
        return [1, 2, 3, 2, 1];
    }
    return Array.from({ length: spec.rows ?? 5 }, (_, row) => row + 1);
}

/**
 * Places of the rack (row by row from the apex, the apex towards the head cushion), with the anchor on the spot.
 */
export function rackPlaces(spec: RackSpec, spot: Point, radius: number): Point[] {
    const rows = rowLengths(spec);
    const spacing = 2 * radius * RACK_GAP;
    const rowStep = spacing * Math.sqrt(3) / 2;
    const anchorRow = spec.anchor === 'apex' ? 0 : Math.floor(rows.length / 2);
    return rows.flatMap((count, row) => Array.from({ length: count }, (_, index) => Point.create(
        spot.getX() + (index - (count - 1) / 2) * spacing,
        spot.getY() - (row - anchorRow) * rowStep,
    )));
}

/**
 * WPA 7.2, 7.8: whether a ball lies within or overlaps the outline of the triangle rack (the outline around the
 * outer balls; its corners are taken as rounded).
 */
export function isInRackArea(spec: RackSpec, spot: Point, radius: number, position: Point, ballRadius: number): boolean {
    const places = rackPlaces(spec, spot, radius);
    const rows = rowLengths(spec);
    const corners = [places[0], places[places.length - rows[rows.length - 1]], places[places.length - 1]];
    return distanceToTriangle(position, corners) < radius * RACK_GAP + ballRadius;
}

function distanceToTriangle(point: Point, [a, b, c]: Point[]): number {
    const side = (p: Point, q: Point): number => (q.getX() - p.getX()) * (point.getY() - p.getY()) - (q.getY() - p.getY()) * (point.getX() - p.getX());
    const [s1, s2, s3] = [side(a, b), side(b, c), side(c, a)];
    if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) {
        return 0;
    }
    return Math.min(distanceToSegment(point, a, b), distanceToSegment(point, b, c), distanceToSegment(point, c, a));
}

function distanceToSegment(point: Point, p: Point, q: Point): number {
    const dx = q.getX() - p.getX();
    const dy = q.getY() - p.getY();
    const t = Math.max(0, Math.min(1, ((point.getX() - p.getX()) * dx + (point.getY() - p.getY()) * dy) / (dx * dx + dy * dy)));
    return point.getDistance(Point.create(p.getX() + t * dx, p.getY() + t * dy));
}

/**
 * The rails along the cushion noses, numbered as PoolTableInfo.railOf numbers them: 1 left of the foot half, 2 foot,
 * 3 right of the foot half, 4 right of the head half, 5 head, 6 left of the head half.
 */
export function railLines(layout: PoolLayout): Record<number, [Point, Point]> {
    const { x0, x1, y0, y1 } = layout;
    const h = (y0 + y1) / 2;
    return {
        1: [Point.create(x0, y0), Point.create(x0, h)],
        2: [Point.create(x0, y0), Point.create(x1, y0)],
        3: [Point.create(x1, y0), Point.create(x1, h)],
        4: [Point.create(x1, h), Point.create(x1, y1)],
        5: [Point.create(x0, y1), Point.create(x1, y1)],
        6: [Point.create(x0, h), Point.create(x0, y1)],
    };
}

/**
 * The rail nearest to the point when it is closer than the distance (on either side of the cushion nose), or null.
 */
export function railAt(layout: PoolLayout, point: Point, distance: number): number | null {
    let nearest: number | null = null;
    let nearestDistance = distance;
    for (const [rail, [p, q]] of Object.entries(railLines(layout))) {
        const railDistance = distanceToSegment(point, p, q);
        if (railDistance < nearestDistance) {
            nearest = Number(rail);
            nearestDistance = railDistance;
        }
    }
    return nearest;
}

/**
 * Which ball goes to which place: the fixed balls, one ball of each group in the back corners when asked, the rest
 * shuffled ("without purposeful or intentional pattern", WPA 4.2, 6.2, 12.2).
 */
export function rackOrder(spec: RackSpec, random: () => number = Math.random): number[] {
    const rows = rowLengths(spec);
    const count = rows.reduce((sum, row) => sum + row, 0);
    const order: (number | null)[] = Array.from({ length: count }, () => null);
    Object.entries(spec.fixed ?? {}).forEach(([place, ball]) => order[Number(place)] = ball);
    const left = spec.balls.filter(ball => !order.includes(ball));
    const take = (filter: (ball: number) => boolean): number => {
        const candidates = left.filter(filter);
        const ball = candidates[Math.floor(random() * candidates.length)];
        left.splice(left.indexOf(ball), 1);
        return ball;
    };
    if (spec.mixedCorners) {
        const corners = [count - rows[rows.length - 1], count - 1];
        const lowFirst = random() < 0.5;
        order[corners[0]] = take(ball => lowFirst === ball < 8);
        order[corners[1]] = take(ball => lowFirst !== ball < 8 && ball !== 8);
    }
    return order.map(ball => ball ?? take(() => true));
}

const ALL_15 = Array.from({ length: 15 }, (_, index) => index + 1);

/** WPA 4.2: the 8 in the middle of the third row, one ball of each group in the back corners */
export const EIGHT_BALL_RACK: RackSpec = { shape: 'triangle', anchor: 'apex', balls: ALL_15, fixed: { 4: 8 }, mixedCorners: true };
/** WEPF 5: the 8 on the eight-ball spot (the anchor), the rest as in WPA */
export const ENGLISH_EIGHT_BALL_RACK: RackSpec = { ...EIGHT_BALL_RACK, anchor: 'middle' };
/** WPA 5.2: the 1 at the apex towards the head, the 9 in the middle on the foot spot */
export const NINE_BALL_RACK: RackSpec = { shape: 'diamond', anchor: 'middle', balls: ALL_15.slice(0, 9), fixed: { 0: 1, 4: 9 } };
/** Not WPA (a rack of some rooms and events): the 1 on the foot spot, the 9 behind it */
export const ONE_ON_SPOT_NINE_BALL_RACK: RackSpec = { ...NINE_BALL_RACK, anchor: 'apex' };
/** WPA 6.2: the 1 at the apex on the foot spot, the 10 in the middle */
export const TEN_BALL_RACK: RackSpec = { shape: 'triangle', rows: 4, anchor: 'apex', balls: ALL_15.slice(0, 10), fixed: { 0: 1, 4: 10 } };
/** WPA 7.2, 12.2, 13.2: fifteen balls in no particular order */
export const FIFTEEN_BALL_RACK: RackSpec = { shape: 'triangle', anchor: 'apex', balls: ALL_15 };
/** WPA 13.2 short rack bank pool: nine balls in a diamond as for 9-ball */
export const NINE_BALL_DIAMOND_RACK: RackSpec = { shape: 'diamond', anchor: 'middle', balls: ALL_15.slice(0, 9) };

/**
 * The balls of the game for the configuration: the cue ball at its home spot, the object balls racked.
 */
export function poolBalls(table: PoolTable, rack: RackSpec, random: () => number = Math.random): GameConfig['balls'] {
    const { layout } = table;
    const places = rackPlaces(rack, layout.footSpot, layout.objectBallRadius);
    const order = rackOrder(rack, random);
    return [
        { type: 'white', radius: layout.cueBallRadius, position: { x: layout.cueBallHome.getX(), y: layout.cueBallHome.getY() } },
        ...order.map((number, index) => ({
            type: 'pool' as const,
            number,
            radius: layout.objectBallRadius,
            position: { x: places[index].getX(), y: places[index].getY() },
        })),
    ];
}
