import { Point } from '../math/Point';

export class TablePot {
    constructor(private readonly _x: number, private readonly _y: number, private readonly _r: number) {
    }

    getCenter(): Point {
        return new Point(this._x, this._y);
    }

    getRadius(): number {
        return this._r;
    }
}
