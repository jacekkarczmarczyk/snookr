import type { Point } from './Point';
import type { SnookrBall } from './SnookrBall';
import type { Collision } from './SnookrBall';
import type { SnookrTableBoundary } from './SnookrTableBoundary';
import type { SnookrTablePots } from './SnookrTablePots';

export class SnookrTable {
    private spots: Point[] | null = null;

    constructor(
        private outerWidth: number,
        private outerLength: number,
        private readonly boundary: SnookrTableBoundary,
        private readonly pots: SnookrTablePots,
        private dCenter: Point,
        private dRadius: number,
    ) {
    }

    getTableBoundary(): SnookrTableBoundary {
        return this.boundary;
    }

    getTablePots(): SnookrTablePots {
        return this.pots;
    }

    setTableWidth(width: number): this {
        this.outerWidth = width;
        return this;
    }

    getTableWidth(): number {
        return this.outerWidth;
    }

    setTableLength(length: number): this {
        this.outerLength = length;
        return this;
    }

    getTableLength(): number {
        return this.outerLength;
    }

    calculateBoundaryTouch(ball: SnookrBall, tMax: number): Collision | null {
        if (!ball.getSpeed().getX() && !ball.getSpeed().getY()) {
            return null;
        }

        const x = ball.getPosition().getX() + ball.getSpeed().getX() * tMax;
        const y = ball.getPosition().getY() + ball.getSpeed().getY() * tMax;
        const r = ball.getBallRadius();
        const border = 8.5;
        if (x - r > border && x + r < this.outerWidth - border && y - r > border && y + r < this.outerLength - border) {
            return null;
        }

        return this.boundary.calculateBoundaryTouch(ball, tMax);
    }

    isInDArea(position: Point): boolean {
        return position.getY() >= this.getDCenter().getY() && (position.getDistance(this.getDCenter())) <= this.getDRadius();
    }

    setDCenter(center: Point): this {
        this.dCenter = center;
        return this;
    }

    getDCenter(): Point {
        return this.dCenter;
    }

    setDRadius(radius: number): this {
        this.dRadius = radius;
        return this;
    }

    getDRadius(): number {
        return this.dRadius;
    }

    /**
     * Spots marked on the cloth (blue, pink, black); null when the table does not say, then the renderer uses the
     * spots of the table size.
     */
    setSpots(spots: Point[] | null): this {
        this.spots = spots;
        return this;
    }

    getSpots(): Point[] | null {
        return this.spots;
    }
}
