/**
 * Plain data of what is drawn, in table units: x across the table (0 .. width), y along it (0 .. length).
 * On the screen table y grows to the right and table x up (TableRenderer.getScreenPosition).
 */
export interface XY {
    x: number;
    y: number;
}

/**
 * A corner of the boundary (the cushion noses and the pocket jaws); d > 0 rounds the corner with an arc touching
 * both sides d from it.
 */
export interface BoundaryPoint extends XY {
    d: number;
}

export interface Pocket extends XY {
    radius: number;
}

/**
 * Lines and spots of a pool table.
 */
export interface PoolMarkings {
    /** The playing surface between the cushion noses */
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    footSpot: XY;
    headSpot: XY;
    centerSpot: XY;
    /** The head string (American tables) */
    headStringY: number;
    /** The baulk line (English tables) */
    baulkY: number | null;
    /** The break box: the sides of it, two lines from the head string to the head cushion */
    breakBox?: { x0: number; x1: number } | null;
    /** Heyball: the points A and B on the head string */
    breakEnds?: { x0: number; x1: number } | null;
}

export interface TableGeometry {
    width: number;
    length: number;
    /** The standard 28-point boundary: for every pocket the jaw points, cushions between them */
    boundaryPoints: BoundaryPoint[];
    pockets: Pocket[];
    /** Snooker: the baulk line goes through the center of the D */
    dCenter: XY;
    dRadius: number;
    /** Snooker: the spots drawn on the cloth */
    spots: XY[];
    /** Pool table: its lines and spots instead of the D and the spots of the colours, diamonds on the rails */
    pool?: PoolMarkings | null;
}

/** A place on the way of a ball at the time */
export interface Moment extends XY {
    t: number;
}

export interface Arc {
    center: XY;
    radius: number;
    alpha1: number;
    alpha2: number;
}

export function distance(a: XY, b: XY): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
}

/** The length of the way through the points */
export function wayLength(way: readonly XY[]): number {
    return way.slice(1).reduce((sum, to, index) => sum + distance(way[index], to), 0);
}

function between(a: XY, b: XY, part: number): XY {
    return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

/** The part of the way between the two lengths from its start */
export function cutWay(way: readonly XY[], from: number, to: number): XY[] {
    const part: XY[] = [];
    let done = 0;
    for (let index = 1; index < way.length; index++) {
        const leg = distance(way[index - 1], way[index]);
        const [start, end] = [Math.max(from, done), Math.min(to, done + leg)];
        if (leg > 0 && start < end) {
            if (!part.length) {
                part.push(between(way[index - 1], way[index], (start - done) / leg));
            }
            part.push(between(way[index - 1], way[index], (end - done) / leg));
        }
        done += leg;
    }
    return part;
}

/** Where the ball is at the time; before its way at the start of it, after it at its end */
export function momentAt(way: readonly Moment[], t: number): XY {
    const next = way.findIndex(moment => moment.t >= t);
    if (next <= 0) {
        return way[next === 0 ? 0 : way.length - 1];
    }
    const [a, b] = [way[next - 1], way[next]];
    return between(a, b, (t - a.t) / (b.t - a.t));
}

export function length({ x, y }: XY): number {
    return Math.sqrt(x * x + y * y);
}

/**
 * The vector scaled to the length (a zero vector becomes [length, 0]).
 */
export function normalize(vector: XY, to = 1): XY {
    const vectorLength = length(vector);
    if (!vectorLength) {
        return { x: to, y: 0 };
    }
    const scale = to / vectorLength;
    return { x: vector.x * scale, y: vector.y * scale };
}

/**
 * Angle of the vector, 0 .. 2π.
 */
export function angle(vector: XY): number {
    const vectorLength = length(vector);
    const alpha = vectorLength ? Math.acos(vector.x / vectorLength) : 0;
    return (alpha && vector.y < 0) ? (Math.PI * 2 - alpha) : alpha;
}

function rotate({ x, y }: XY, alpha: number): XY {
    const sin = Math.sin(alpha);
    const cos = Math.cos(alpha);
    return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/**
 * The straight part of the boundary from p1 to p2, shortened by the arcs at both ends.
 */
export function boundarySegment(p1: XY, p2: XY, startOffset = 0, endOffset = 0): [XY, XY] {
    const w1 = normalize({ x: p2.x - p1.x, y: p2.y - p1.y }, startOffset);
    const w2 = normalize({ x: p1.x - p2.x, y: p1.y - p2.y }, endOffset);
    return [{ x: p1.x + w1.x, y: p1.y + w1.y }, { x: p2.x + w2.x, y: p2.y + w2.y }];
}

/**
 * The arc rounding the corner p2 (between p1 and p3), touching both sides d from the corner.
 */
export function boundaryArc(p1: XY, p2: XY, p3: XY, d: number): Arc {
    const w1 = { x: p1.x - p2.x, y: p1.y - p2.y };
    const w2 = { x: p3.x - p2.x, y: p3.y - p2.y };
    const alpha = angle(w1);

    // in the coordinates moved to p2 and rotated by -alpha
    const beta = angle(w2) - alpha;
    const gamma = beta - Math.sign(rotate(w2, -alpha).y) * Math.PI / 2;

    const x0 = d;
    const y0 = d * (1 + Math.sin(gamma)) / Math.cos(gamma);
    const radius = Math.abs(y0);

    let alpha1;
    let alpha2;
    if (y0 > 0) {
        alpha1 = beta + Math.PI / 2;
        alpha2 = 3 * Math.PI / 2;
    } else {
        alpha2 = Math.PI / 2;
        alpha1 = beta - Math.PI / 2;
    }

    // back to the table coordinates
    alpha1 = (alpha1 + 2 * Math.PI) % (2 * Math.PI) + alpha;
    alpha2 = (alpha2 + 2 * Math.PI) % (2 * Math.PI) + alpha;
    const center = rotate({ x: x0, y: y0 }, alpha);

    return { center: { x: center.x + p2.x, y: center.y + p2.y }, radius, alpha1, alpha2 };
}
