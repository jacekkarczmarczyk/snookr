import { Point } from '../math/Point';

export class TableBoundaryPoint {
    constructor(private readonly _x: number, private readonly _y: number, private readonly _d: number) {
    }

    getPoint(): Point {
        return Point.create(this._x, this._y);
    }

    getX(): number {
        return this._x;
    }

    getY(): number {
        return this._y;
    }

    getD(): number {
        return this._d;
    }
}
