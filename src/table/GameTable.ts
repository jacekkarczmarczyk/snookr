import { LineSegment } from '../math/LineSegment';
import type { Point } from '../math/Point';
import type { PoolLayout } from './poolTable';
import type { CueBallZone } from '../rules';
import type { TableBoundary } from '../physics/TableBoundary';
import type { TablePots } from '../physics/TablePots';

export class GameTable {
    private spots: Point[] | null = null;
    private poolLayout: PoolLayout | null = null;

    constructor(
        private outerWidth: number,
        private outerLength: number,
        private readonly boundary: TableBoundary,
        private readonly pots: TablePots,
        private dCenter: Point,
        private dRadius: number,
    ) {
    }

    getTableBoundary(): TableBoundary {
        return this.boundary;
    }

    getTablePots(): TablePots {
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

    isInDArea(position: Point): boolean {
        return position.getY() >= this.getDCenter().getY() && (position.getDistance(this.getDCenter())) <= this.getDRadius();
    }

    /**
     * Whether the cue ball (of the radius) may be put there when it is in hand in the zone: the D, behind the head
     * string (the kitchen, WPA 1.6), in the break box (the part of the kitchen between its lines),
     * on the head string near the side cushions (heyball), behind the baulk line (English pool) or anywhere on the playing surface.
     */
    isInZone(position: Point, zone: CueBallZone, radius: number): boolean {
        const layout = this.poolLayout;
        if (zone === 'anywhere' && !layout) {
            // snooker: the cue ball in hand anywhere (Snooker Shootout R15)
            const area = this.getCushionLines();
            const x = position.getX();
            const y = position.getY();
            return x >= area.x0 + radius && x <= area.x1 - radius && y >= area.y0 + radius && y <= area.y1 - radius;
        }
        if (zone === 'D' || !layout) {
            return this.isInDArea(position);
        }
        const x = position.getX();
        const y = position.getY();
        const onSurface = x >= layout.x0 + radius && x <= layout.x1 - radius && y >= layout.y0 + radius && y <= layout.y1 - radius;
        switch (zone) {
            case 'kitchen':
                return onSurface && y >= layout.headStringY;
            case 'breakBox':
                return onSurface && y >= layout.headStringY && (!layout.breakBox || (x >= layout.breakBox.x0 && x <= layout.breakBox.x1));
            case 'breakEnds':
                // IHPA 6(a), (e): the edge of the cue ball on the head string, its centre not over it
                return onSurface && y >= layout.headStringY && y <= layout.headStringY + radius
                    && (!layout.breakEnds || x <= layout.breakEnds.x0 || x >= layout.breakEnds.x1);
            case 'baulk':
                return onSurface && y >= (layout.baulkY ?? layout.headStringY);
            default:
                return onSurface;
        }
    }

    /** The cloth between the noses of the cushions */
    getPlayingSurface(): { x0: number; x1: number; y0: number; y1: number } {
        return this.poolLayout ?? this.getCushionLines();
    }

    /**
     * The noses of the cushions: the long straight elements of the boundary (the pocket jaws are short), the ones
     * across the table give the ends, the ones along it the sides.
     */
    private getCushionLines(): { x0: number; x1: number; y0: number; y1: number } {
        const minLength = this.outerWidth / 5;
        const area = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
        this.boundary.getBoundaryElements().forEach(element => {
            if (!(element instanceof LineSegment) || element.getP1().getDistance(element.getP2()) < minLength) {
                return;
            }
            const [p1, p2] = [element.getP1(), element.getP2()];
            if (Math.abs(p1.getX() - p2.getX()) < Math.abs(p1.getY() - p2.getY())) {
                area.x0 = Math.min(area.x0, p1.getX());
                area.x1 = Math.max(area.x1, p1.getX());
            } else {
                area.y0 = Math.min(area.y0, p1.getY());
                area.y1 = Math.max(area.y1, p1.getY());
            }
        });
        return area;
    }

    /**
     * Lines and spots of a pool table; null for snooker (the D and the spots of the colours).
     */
    setPoolLayout(layout: PoolLayout | null): this {
        this.poolLayout = layout;
        return this;
    }

    getPoolLayout(): PoolLayout | null {
        return this.poolLayout;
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
