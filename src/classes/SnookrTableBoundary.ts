import { LineArc } from './LineArc';
import { LineSegment } from './LineSegment';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import type { Collision } from './SnookrBall';
import type { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import { Vector } from './Vector';

export type BoundaryElement = LineSegment | LineArc;

/** A cushion hit: the collision and the index of the boundary element hit */
export interface BoundaryTouch {
    collision: Collision;
    element: number;
}

export class SnookrTableBoundary {
    private _boundaryPoints: SnookrTableBoundaryPoint[] = [];
    private _boundaryElements: BoundaryElement[] = [];
    private _boundaryArcBalls: (SnookrBall | null)[] = [];
    /** The side of every segment the table is on (see SnookrBall.calculateLineSegmentCollision) */
    private _inside = 1;

    constructor(points: SnookrTableBoundaryPoint[] = []) {
        this.setBoundaryPoints(points);
    }

    getBoundaryPoints(): SnookrTableBoundaryPoint[] {
        return this._boundaryPoints;
    }

    setBoundaryPoints(points: SnookrTableBoundaryPoint[]): void {
        this._boundaryPoints = points;
        this._boundaryElements = [];

        for (let i = 0; i < points.length; i++) {
            const startOffset = points[i].getD();
            const endOffset = points[(i + 1) % points.length].getD();
            const p1 = points[(i + points.length - 1) % points.length].getPoint();
            const p2 = points[i].getPoint();
            const p3 = points[(i + 1) % points.length].getPoint();
            const d = points[i].getD();

            if (startOffset) {
                this._boundaryElements.push(SnookrTableBoundary.createLineArc(p1, p2, p3, d));
            }

            this._boundaryElements.push(SnookrTableBoundary.createLineSegment(p2, p3, startOffset, endOffset));
        }

        // the segments go round the table in the order of the points: anticlockwise (a positive area) has the table on
        // the left of every segment
        const area = points.reduce((sum, point, i) => {
            const next = points[(i + 1) % points.length];
            return sum + point.getX() * next.getY() - next.getX() * point.getY();
        }, 0);
        this._inside = area < 0 ? -1 : 1;

        this._boundaryArcBalls = this._boundaryElements.map(function (arc) {
            if (arc instanceof LineArc) {
                return new SnookrBall(arc.getRadius(), 'cushion', arc.getCenter());
            } else {
                return null;
            }
        });
    }

    getBoundaryElements(): BoundaryElement[] {
        return this._boundaryElements;
    }

    /**
     * The first cushion the ball hits within tMax, with the index of the boundary element.
     */
    calculateBoundaryTouch(ball: SnookrBall, tMax: number): BoundaryTouch | null {
        let firstTouch: BoundaryTouch | null = null;
        const boundaryArcBalls = this._boundaryArcBalls;
        const inside = this._inside;

        this.getBoundaryElements().forEach(function (boundaryElement, index) {
            let collision: Collision | null = null;
            if (boundaryElement instanceof LineSegment) {
                collision = ball.calculateLineSegmentCollision(boundaryElement, tMax, inside);
            } else if (boundaryElement instanceof LineArc) {
                collision = ball.calculateLineArcCollision(boundaryArcBalls[index]!, tMax);
            }

            if (collision && (firstTouch === null || collision.getCollisionTime() < firstTouch.collision.getCollisionTime())) {
                firstTouch = { collision, element: index };
            }
        });

        return firstTouch;
    }

    static createLineSegment(p1: Point, p2: Point, startOffset = 0, endOffset = 0): LineSegment {
        const w1 = p1.createVectorTo(p2).normalize(startOffset);
        const w2 = p2.createVectorTo(p1).normalize(endOffset);
        return new LineSegment(p1.translate(w1), p2.translate(w2));
    }

    static createLineArc(p1: Point, p2: Point, p3: Point, d: number): LineArc {
        const w1 = p2.createVectorTo(p1);
        const w2 = p2.createVectorTo(p3);
        const alpha = w1.getAngle();

        // Translate: (-p2.x, -p2.y)
        // Rotate: -alpha
        //
        const beta = w2.getAngle() - alpha;
        const gamma = beta - Math.sign(w2.clone().rotate(-alpha).getY()) * Math.PI / 2;

        // Calculating center and radius of the circle
        //
        let x0 = d;
        let y0 = d * (1 + Math.sin(gamma)) / Math.cos(gamma);
        const r = Math.abs(y0);

        let angle1, angle2;
        if (y0 > 0) {
            angle1 = beta + Math.PI / 2;
            angle2 = 3 * Math.PI / 2;
        } else {
            angle2 = Math.PI / 2;
            angle1 = beta - Math.PI / 2;
        }

        // Restore coordinates
        // Rotate: alpha
        // Translate: (p2.x, p2.y)
        //
        angle1 = (angle1 + 2 * Math.PI) % (2 * Math.PI) + alpha;
        angle2 = (angle2 + 2 * Math.PI) % (2 * Math.PI) + alpha;

        const s = Vector.create(x0, y0).rotate(alpha);
        x0 = s.getX() + p2.getX();
        y0 = s.getY() + p2.getY();

        return new LineArc(Point.create(x0, y0), r, angle1, angle2);
    }
}
