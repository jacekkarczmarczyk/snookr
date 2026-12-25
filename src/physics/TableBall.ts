import { Point } from '../math/Point';
import { Vector } from '../math/Vector';

export type BallColor = 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';
/** 'pool': an object ball of pool, told apart by its number */
export type BallType = 'white' | BallColor | 'pool';

export class TableBall {
    private position: Point;
    private initialPosition: Point;
    private readonly speed = Vector.create();
    /**
     * The rolling part of the spin (around the horizontal axes) as a speed: the top of the ball moves by it relative
     * to the centre, the bottom against it. Equal to the speed the ball rolls, more is follow, against it draw.
     */
    private readonly rollSpeed = Vector.create();
    /** The spin around the vertical axis as the speed of the equator, + clockwise seen from above (left side spin) */
    private sideSpin = 0;
    private potted = false;

    /**
     * @param ballNumber number of a pool ball (0 the cue ball, 1-15); null for snooker balls
     */
    constructor(private ballRadius: number, private readonly ballType: BallType, position: Point, private readonly ballNumber: number | null = null) {
        this.position = position;
        this.initialPosition = position;
    }

    static create(ballRadius: number, ballType: BallType, position: Point, ballNumber: number | null = null): TableBall {
        return new TableBall(ballRadius, ballType, position, ballNumber);
    }

    getBallNumber(): number | null {
        return this.ballNumber;
    }

    resetBall(): this {
        this.setPosition(this.getInitialPosition());
        this.setSpeed(Vector.create());
        this.setRollSpeed(Vector.create());
        this.setSideSpin(0);
        this.setPotted(false);
        return this;
    }

    isPotted(): boolean {
        return this.potted;
    }

    setPotted(potted = true): this {
        this.potted = potted;
        this.setSpeed(Vector.create());
        this.setRollSpeed(Vector.create());
        this.setSideSpin(0);
        return this;
    }

    getBallRadius(): number {
        return this.ballRadius;
    }

    /** A match recorded with balls of another size is played again (setTableShape) */
    setBallRadius(ballRadius: number): this {
        this.ballRadius = ballRadius;
        return this;
    }

    getBallType(): BallType {
        return this.ballType;
    }

    setPosition(position: Point): this {
        this.position = Point.create(position.getX(), position.getY());
        return this;
    }

    getPosition(): Point {
        return this.position;
    }

    getInitialPosition(): Point {
        return this.initialPosition;
    }

    /**
     * Pool: the place of the ball in a new rack (the order of the rack is drawn for every frame).
     */
    setInitialPosition(position: Point): this {
        this.initialPosition = position;
        return this;
    }

    randomizePosition(randomness: number): this {
        const maxRnd = randomness * this.getBallRadius();
        const rnd = () => Math.random() * 2 * maxRnd - maxRnd;
        this.position = new Point(this.position.getX() + rnd(), this.position.getY() + rnd());
        return this;
    }

    setSpeed(speed: Vector): this {
        this.speed.setX(speed.getX());
        this.speed.setY(speed.getY());
        return this;
    }

    getSpeed(): Vector {
        return this.speed;
    }

    setRollSpeed(rollSpeed: Vector): this {
        this.rollSpeed.setX(rollSpeed.getX());
        this.rollSpeed.setY(rollSpeed.getY());
        return this;
    }

    getRollSpeed(): Vector {
        return this.rollSpeed;
    }

    /** Neither moves nor is about to (a ball spinning on the spot rolls away) */
    isStopped(): boolean {
        return !this.speed.getX() && !this.speed.getY() && !this.rollSpeed.getX() && !this.rollSpeed.getY();
    }

    setSideSpin(sideSpin: number): this {
        this.sideSpin = sideSpin;
        return this;
    }

    getSideSpin(): number {
        return this.sideSpin;
    }

    isPartiallyHiddenBehind(cueBall: TableBall, hidingBall: TableBall): boolean {
        const cx = cueBall.getPosition().getX();
        const cy = cueBall.getPosition().getY();
        const cr = cueBall.getBallRadius();
        const or = this.getBallRadius();
        const bx = hidingBall.getPosition().getX();
        const by = hidingBall.getPosition().getY();
        const br = hidingBall.getBallRadius();

        // S - punkt przeciecia stycznych krzyzowych do cueBall i hidingBall
        const sx = cx + (bx - cx) * cr / (cr + br);
        const sy = cy + (by - cy) * cr / (cr + br);

        const SB = Point.create(sx, sy).createVectorTo(hidingBall.getPosition());
        const SO = Point.create(sx, sy).createVectorTo(this.getPosition());

        // beta - kat miedzy linia SO a styczna do hidingBall przechodzaca przez S
        const alpha = Math.asin(br / SB.getLength());
        const sbAngle = SB.getAngle();
        const sAngleRange: [number, number] = [sbAngle - alpha, sbAngle + alpha];

        // beta - kat miedzy linia SO a styczna do this przechodzaca przez S
        const beta = Math.asin(or / SO.getLength());
        const soAngle = SO.getAngle();
        const mAngleRange: [number, number] = [soAngle - beta, soAngle + beta];

        const between = (range1: [number, number], range2: [number, number]) => (range1[0] >= range2[0] && range1[0] <= range2[1]) || (range1[1] >= range2[0] && range1[1] <= range2[1]);
        const add = (range: [number, number], angle: number): [number, number] => [range[0] + angle, range[1] + angle];
        return between(mAngleRange, sAngleRange)
            || between(add(mAngleRange, Math.PI * 2), sAngleRange)
            || between(add(mAngleRange, -Math.PI * 2), sAngleRange);
    }

    isHiddenBehind(cueBall: TableBall, hidingBall: TableBall): boolean {
        const cx = cueBall.getPosition().getX();
        const cy = cueBall.getPosition().getY();
        const cr = cueBall.getBallRadius();
        const or = this.getBallRadius();
        const bx = hidingBall.getPosition().getX();
        const by = hidingBall.getPosition().getY();
        const br = hidingBall.getBallRadius();

        // S - punkt przeciecia stycznych krzyzowych do cueBall i hidingBall
        const sx = cx + (bx - cx) * cr / (cr + br);
        const sy = cy + (by - cy) * cr / (cr + br);

        const SB = Point.create(sx, sy).createVectorTo(hidingBall.getPosition());
        const SO = Point.create(sx, sy).createVectorTo(this.getPosition());

        // beta - kat miedzy linia SO a styczna do hidingBall przechodzaca przez S
        const alpha = Math.asin(br / SB.getLength());
        const sbAngle = SB.getAngle();
        const sAngleRange: [number, number] = [sbAngle - alpha, sbAngle + alpha];

        // beta - kat miedzy linia SO a styczna do this przechodzaca przez S
        const beta = Math.asin(or / SO.getLength());
        const soAngle = SO.getAngle();
        const mAngleRange: [number, number] = [soAngle - beta, soAngle + beta];

        const between = (range1: [number, number], range2: [number, number]) => range1[0] >= range2[0] && range1[0] <= range2[1] && range1[1] >= range2[0] && range1[1] <= range2[1];
        const add = (range: [number, number], angle: number): [number, number] => [range[0] + angle, range[1] + angle];
        return between(mAngleRange, sAngleRange)
            || between(add(mAngleRange, Math.PI * 2), sAngleRange)
            || between(add(mAngleRange, -Math.PI * 2), sAngleRange);
    }
}
