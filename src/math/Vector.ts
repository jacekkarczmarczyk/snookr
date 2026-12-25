import { Point } from './Point';

export class Vector {
    private computedLength: number | null = null;
    private computedAngle: number | null = null;
    private computedSin: number | null = null;
    private computedCos: number | null = null;

    constructor(private x = 0, private y = 0) {
    }

    dirty(): void {
        this.computedLength = null;
        this.computedAngle = null;
        this.computedSin = null;
        this.computedCos = null;
    }

    clone(): Vector {
        return new Vector(this.x, this.y);
    }

    static create(x = 0, y = 0): Vector {
        return new Vector(x, y);
    }

    setX(x: number): this {
        this.x = x;
        this.dirty();
        return this;
    }

    getX(): number {
        return this.x;
    }

    setY(y: number): this {
        this.y = y;
        this.dirty();
        return this;
    }

    getY(): number {
        return this.y;
    }

    getLength(): number {
        if (this.computedLength === null) {
            this.computedLength = Math.sqrt(this.x * this.x + this.y * this.y);
        }
        return this.computedLength;
    }

    getSin(): number {
        if (this.computedSin === null) {
            this.computedSin = this.y / this.getLength();
        }
        return this.computedSin;
    }

    getCos(): number {
        if (this.computedCos === null) {
            this.computedCos = this.x / this.getLength();
        }
        return this.computedCos;
    }

    getAngle(): number {
        if (this.computedAngle === null) {
            const length = this.getLength();
            const angle = length ? Math.acos(this.x / length) : 0;
            this.computedAngle = (angle && this.y < 0) ? (Math.PI * 2 - angle) : angle;
        }
        return this.computedAngle;
    }

    add(vector: Vector): this {
        this.x += vector.getX();
        this.y += vector.getY();
        this.dirty();
        return this;
    }

    subtract(vector: Vector): this {
        this.x -= vector.getX();
        this.y -= vector.getY();
        this.dirty();
        return this;
    }

    scale(scale: number): this {
        this.x *= scale;
        this.y *= scale;
        this.dirty();
        return this;
    }

    normalize(normalizeTo = 1): this {
        const length = this.getLength();
        if (!length) {
            this.x = normalizeTo;
            this.y = 0;
        } else {
            const scale = normalizeTo / length;
            this.x *= scale;
            this.y *= scale;
        }
        this.dirty();
        return this;
    }

    rotate(angle: number): this {
        const sin = Math.sin(angle);
        const cos = Math.cos(angle);
        const x = this.x * cos - this.y * sin;
        const y = this.x * sin + this.y * cos;
        this.x = x;
        this.y = y;
        this.dirty();
        return this;
    }

    toPoint(): Point {
        return Point.create(this.x, this.y);
    }
}
