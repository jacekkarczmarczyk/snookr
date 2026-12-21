import type { Point } from './Point';

/**
 * Immutable data object
 */
export class LineArc {
    constructor(
        private readonly center: Point,
        private readonly radius: number,
        private readonly alpha1: number,
        private readonly alpha2: number,
    ) {
    }

    getCenter(): Point {
        return this.center;
    }

    getRadius(): number {
        return this.radius;
    }

    getAlpha1(): number {
        return this.alpha1;
    }

    getAlpha2(): number {
        return this.alpha2;
    }
}
