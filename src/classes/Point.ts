import { Vector } from './Vector';
import type { LineSegment } from './LineSegment';

/**
 * Immutable data object
 */
export class Point {
    constructor(private readonly x = 0, private readonly y = 0) {
    }

    static create(x = 0, y = 0): Point {
        if (isNaN(x) || isNaN(y)) {
            throw new Error('Invalid parameter');
        }
        return new Point(x, y);
    }

    getX(): number {
        return this.x;
    }

    getY(): number {
        return this.y;
    }

    getDistance(point: Point): number {
        const dx = this.x - point.getX();
        const dy = this.y - point.getY();
        return Math.sqrt(dx * dx + dy * dy);
    }

    getLineDistance(lineSegment: LineSegment): number {
        const x1 = lineSegment.getP1().getX();
        const y1 = lineSegment.getP1().getY();
        const x2 = lineSegment.getP2().getX();
        const y2 = lineSegment.getP2().getY();

        return Math.abs(((y1 - y2) * this.getX() + (x2 - x1) * this.getY() + (x1 * y2 - x2 * y1)) / Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1)));
    }

    translate(vector: Vector, scale = 1): Point {
        return Point.create(this.x + scale * vector.getX(), this.y + scale * vector.getY());
    }

    createVectorTo(point: Point): Vector {
        return Vector.create(point.getX() - this.getX(), point.getY() - this.getY());
    }
}
