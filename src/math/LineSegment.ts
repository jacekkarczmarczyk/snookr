import { Point } from './Point';
import type { Vector } from './Vector';

/**
 * Immutable data object
 */
export class LineSegment {
    private readonly p1: Point;
    private readonly p2: Point;
    private readonly w: Vector;

    constructor(source: Point, destination: Point | Vector) {
        this.p1 = source;
        this.p2 = destination instanceof Point ? destination : source.translate(destination);
        this.w = destination instanceof Point ? source.createVectorTo(destination) : destination;
    }

    getP1(): Point {
        return this.p1;
    }

    getP2(): Point {
        return this.p2;
    }

    getVector(): Vector {
        return this.w;
    }
}
