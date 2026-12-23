import { LineSegment } from './LineSegment';
import type { SnookrBall } from './SnookrBall';
import type { SnookrGame } from './SnookrGame';
import { CUSHION_RESTITUTION, ROLLING_DECELERATION } from './snookrRealPhysics';

/** The kinds of the events of FlatPhysics.events (the ShotEvent types) */
export const FLAT_POT = 0;
export const FLAT_CUSHION = 1;
export const FLAT_BALLS = 2;

/**
 * Numbers per event: the kind, the ball (ball1), the pot / the element of the boundary / ball2, then x, y of the ball
 * (a cushion, two balls) and x, y of ball2 (two balls).
 */
export const FLAT_EVENT_SIZE = 7;

/** Numbers per element of the boundary: 0 a segment (p1x, p1y, p2x, p2y, sin, cos), 1 an arc (cx, cy, r) */
const ELEMENT_SIZE = 7;
const SEGMENT = 0;

/** The tangent of a jaw: the vector to the centre of the arc rotated by -90° (SnookrBall.calculateLineArcCollision) */
const TANGENT_SIN = Math.sin(-Math.PI / 2);
const TANGENT_COS = Math.cos(-Math.PI / 2);

/**
 * The physics of SnookrPhysics (recalculatePositions and slowDown) on flat arrays of numbers, for the simulated shots
 * of Claude: no objects in the loop, several times faster than the classes. The same operations in the same order as
 * the classes, so the same result to the bit (snookrFlatPhysics.test.ts plays the same shots on both): a change of
 * the physics of the classes has to be made here too.
 */
export class FlatPhysics {
    readonly x: Float64Array;
    readonly y: Float64Array;
    readonly vx: Float64Array;
    readonly vy: Float64Array;
    /** The forward spin (a vector) and the side spin */
    readonly fx: Float64Array;
    readonly fy: Float64Array;
    readonly side: Float64Array;
    readonly potted: Uint8Array;
    /** The reach of every ball (ShotLog.track): min x, max x, min y, max y, from the positions at the start */
    readonly reach: Float64Array;
    /** The events of the shot, in order, FLAT_EVENT_SIZE numbers each */
    readonly events: number[] = [];
    /** The ball the cue ball touched first in the shot, -1 for none */
    firstTouched = -1;

    private readonly count: number;
    private readonly radius: Float64Array;
    private readonly white: Uint8Array;
    private readonly pots: Float64Array;
    private readonly elements: Float64Array;
    private readonly inside: number;
    private readonly forwardRatio: number;
    private readonly sideRatio: number;

    // the first event of the step (getFirstEvent), kept in fields: no object for it
    private eventTime = 0;
    private eventKind = -1;
    private eventBall = 0;
    private eventOther = 0;
    private eventSin = 0;
    private eventCos = 0;
    private eventDx = 0;
    private eventDy = 0;

    /**
     * @param balls the balls of the shot, as they are (positions, speeds, spins, potted)
     */
    constructor(game: SnookrGame, balls: readonly SnookrBall[]) {
        const n = balls.length;
        this.count = n;
        this.x = new Float64Array(n);
        this.y = new Float64Array(n);
        this.vx = new Float64Array(n);
        this.vy = new Float64Array(n);
        this.fx = new Float64Array(n);
        this.fy = new Float64Array(n);
        this.side = new Float64Array(n);
        this.potted = new Uint8Array(n);
        this.reach = new Float64Array(4 * n);
        this.radius = new Float64Array(n);
        this.white = new Uint8Array(n);
        balls.forEach((ball, i) => {
            this.x[i] = ball.getPosition().getX();
            this.y[i] = ball.getPosition().getY();
            this.vx[i] = ball.getSpeed().getX();
            this.vy[i] = ball.getSpeed().getY();
            this.fx[i] = ball.getForwardSpin().getX();
            this.fy[i] = ball.getForwardSpin().getY();
            this.side[i] = ball.getSideSpin();
            this.potted[i] = ball.isPotted() ? 1 : 0;
            this.radius[i] = ball.getBallRadius();
            this.white[i] = ball.getBallType() === 'white' ? 1 : 0;
            this.reach.set([this.x[i], this.x[i], this.y[i], this.y[i]], 4 * i);
        });

        const pots = game.getTablePots().getPots();
        this.pots = new Float64Array(3 * pots.length);
        pots.forEach((pot, k) => this.pots.set([pot.getCenter().getX(), pot.getCenter().getY(), pot.getRadius()], 3 * k));

        const elements = game.getTableBoundary().getBoundaryElements();
        this.elements = new Float64Array(ELEMENT_SIZE * elements.length);
        elements.forEach((element, e) => {
            if (element instanceof LineSegment) {
                const w = element.getVector();
                this.elements.set([SEGMENT, element.getP1().getX(), element.getP1().getY(), element.getP2().getX(), element.getP2().getY(), -w.getSin(), w.getCos()], ELEMENT_SIZE * e);
            } else {
                this.elements.set([1, element.getCenter().getX(), element.getCenter().getY(), element.getRadius()], ELEMENT_SIZE * e);
            }
        });
        this.inside = game.getTableBoundary().getInside();
        this.forwardRatio = game.getPhysics().getSetting('forwardSpinLinearSlowdownRatio');
        this.sideRatio = game.getPhysics().getSetting('sideSpinLinearSlowdownRatio');
    }

    allStopped(): boolean {
        for (let i = 0; i < this.count; i++) {
            if (this.vx[i] || this.vy[i]) {
                return false;
            }
        }
        return true;
    }

    /**
     * ShotLog.track: the reach of the balls on the table.
     */
    track(): void {
        const reach = this.reach;
        for (let i = 0; i < this.count; i++) {
            if (this.potted[i]) {
                continue;
            }
            const o = 4 * i;
            reach[o] = Math.min(reach[o], this.x[i]);
            reach[o + 1] = Math.max(reach[o + 1], this.x[i]);
            reach[o + 2] = Math.min(reach[o + 2], this.y[i]);
            reach[o + 3] = Math.max(reach[o + 3], this.y[i]);
        }
    }

    /**
     * SnookrPhysics.recalculatePositions: the balls moved by one step, the events of it added.
     */
    step(frameLength: number): void {
        const { x, y, vx, vy, fx, fy, side, potted, count } = this;
        let timeLeft = frameLength;
        do {
            this.findFirstEvent(timeLeft);
            const time = this.eventTime;
            for (let i = 0; i < count; i++) {
                if (!potted[i]) {
                    x[i] = x[i] + time * vx[i];
                    y[i] = y[i] + time * vy[i];
                }
            }

            const i = this.eventBall;
            if (this.eventKind === FLAT_POT) {
                potted[i] = 1;
                vx[i] = 0;
                vy[i] = 0;
                fx[i] = 0;
                fy[i] = 0;
                side[i] = 0;
                this.events.push(FLAT_POT, i, this.eventOther, 0, 0, 0, 0);
            } else if (this.eventKind === FLAT_CUSHION) {
                this.events.push(FLAT_CUSHION, i, this.eventOther, x[i], y[i], 0, 0);
                const back = -0.001 * time;
                x[i] = x[i] + back * vx[i];
                y[i] = y[i] + back * vy[i];
                // SnookrBall.createCushionCollision
                const sin = this.eventSin;
                const cos = this.eventCos;
                const sx = vx[i];
                const sy = vy[i];
                const length = Math.sqrt(sx * sx + sy * sy);
                const across = (sx * sin + sy * cos) * CUSHION_RESTITUTION;
                const along = sx * cos - sy * sin - side[i] * length;
                vx[i] = along * cos - across * sin;
                vy[i] = -across * cos - along * sin;
                fx[i] = 0;
                fy[i] = 0;
                side[i] = 0;
            } else if (this.eventKind === FLAT_BALLS) {
                const j = this.eventOther;
                this.events.push(FLAT_BALLS, i, j, x[i], y[i], x[j], y[j]);
                // SnookrBall.calculateBallCollision
                const v1x = vx[i];
                const v1y = vy[i];
                const v2x = vx[j];
                const v2y = vy[j];
                const dtx = this.eventDx + time * (v2x - v1x);
                const dty = this.eventDy + time * (v2y - v1y);
                const sin2 = dty ** 2;
                const cos2 = dtx ** 2;
                const d2 = sin2 + cos2;
                const sincos = dtx * dty;
                const mx = (v2x - v1x) * sincos;
                const my = (v2y - v1y) * sincos;
                vx[i] = (v2x * cos2 + v1x * sin2 + my) / d2;
                vy[i] = (v2y * sin2 + v1y * cos2 + mx) / d2;
                vx[j] = (v1x * cos2 + v2x * sin2 - my) / d2;
                vy[j] = (v1y * sin2 + v2y * cos2 - mx) / d2;
                if (this.firstTouched < 0) {
                    if (this.white[i]) {
                        this.firstTouched = j;
                    } else if (this.white[j]) {
                        this.firstTouched = i;
                    }
                }
            }

            timeLeft -= time;
        } while (timeLeft > 0);

        this.slowDown(frameLength);
    }

    /**
     * SnookrPhysics.slowDown of the balls on the table.
     */
    private slowDown(timeDiff: number): void {
        const { vx, vy, fx, fy, side, potted, count, forwardRatio, sideRatio } = this;
        const deceleration = ROLLING_DECELERATION * timeDiff;
        for (let i = 0; i < count; i++) {
            if (potted[i]) {
                continue;
            }
            let leftX = fx[i];
            let leftY = fy[i];
            let toBallX: number;
            let toBallY: number;
            if (Math.sqrt(leftX * leftX + leftY * leftY) > forwardRatio) {
                toBallX = leftX * forwardRatio;
                toBallY = leftY * forwardRatio;
                leftX = leftX - toBallX;
                leftY = leftY - toBallY;
            } else {
                // the classes give the ball the spin vector itself and subtract it from itself: both are left zero
                leftX = leftX - leftX;
                leftY = leftY - leftY;
                toBallX = leftX;
                toBallY = leftY;
            }
            side[i] = Math.sign(side[i]) * Math.max(0, Math.abs(side[i]) - sideRatio);
            const speedLength = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
            const scale = speedLength > deceleration ? 1 - deceleration / speedLength : 0;
            vx[i] = vx[i] * scale + toBallX;
            vy[i] = vy[i] * scale + toBallY;
            fx[i] = leftX;
            fy[i] = leftY;
        }
    }

    /**
     * SnookrPhysics.getFirstEvent: the pots, the cushions, then two balls; the earliest wins, the first found of the
     * same time.
     */
    private findFirstEvent(frameLength: number): void {
        const { x, y, vx, vy, potted, count, radius, pots, elements, inside } = this;
        this.eventTime = frameLength;
        this.eventKind = -1;

        // SnookrTablePot.calculatePot
        for (let i = 0; i < count; i++) {
            if (potted[i]) {
                continue;
            }
            for (let k = 0; k < pots.length; k += 3) {
                const dx = x[i] - pots[k];
                const dy = y[i] - pots[k + 1];
                const pr = pots[k + 2];
                const a = vx[i] * vx[i] + vy[i] * vy[i];
                const b = 2 * (dx * vx[i] + dy * vy[i]);
                const c = dx * dx + dy * dy - pr * pr;
                const delta = b * b - 4 * a * c;
                if (delta <= 0) {
                    continue;
                }
                const t1 = (-b - Math.sqrt(delta)) / 2 / a;
                const t2 = (-b + Math.sqrt(delta)) / 2 / a;
                const time = t1 >= 0 && t1 <= frameLength ? t1 : (t2 >= 0 && t2 <= frameLength ? t2 : null);
                if (time !== null && time < this.eventTime) {
                    this.eventTime = time;
                    this.eventKind = FLAT_POT;
                    this.eventBall = i;
                    this.eventOther = k / 3;
                }
            }
        }

        // SnookrBall.calculateLineSegmentCollision and calculateLineArcCollision
        for (let i = 0; i < count; i++) {
            if (potted[i]) {
                continue;
            }
            const sx = vx[i];
            const sy = vy[i];
            for (let o = 0; o < elements.length; o += ELEMENT_SIZE) {
                let time: number;
                let sin: number;
                let cos: number;
                if (elements[o] === SEGMENT) {
                    sin = elements[o + 5];
                    cos = elements[o + 6];
                    const vOut = -inside * (sx * sin + sy * cos);
                    if (vOut <= 0) {
                        continue;
                    }
                    const p1x = elements[o + 1] * cos - elements[o + 2] * sin;
                    const p2x = elements[o + 3] * cos - elements[o + 4] * sin;
                    const p1y = elements[o + 1] * sin + elements[o + 2] * cos;
                    const x0 = x[i] * cos - y[i] * sin;
                    const y0 = x[i] * sin + y[i] * cos;
                    const distance = inside * (y0 - p1y);
                    if (distance <= -radius[i]) {
                        continue;
                    }
                    time = Math.max(0, (distance - radius[i]) / vOut);
                    if (time >= frameLength) {
                        continue;
                    }
                    const xt = x0 + (sx * cos - sy * sin) * time;
                    if (xt <= Math.min(p1x, p2x) || xt >= Math.max(p1x, p2x)) {
                        continue;
                    }
                } else {
                    const toCenterX = elements[o + 1] - x[i];
                    const toCenterY = elements[o + 2] - y[i];
                    const approach = sx * toCenterX + sy * toCenterY;
                    if (approach <= 0) {
                        continue;
                    }
                    const rSum = radius[i] + elements[o + 3];
                    const a = sx ** 2 + sy ** 2;
                    const c = toCenterX ** 2 + toCenterY ** 2 - rSum ** 2;
                    time = 0;
                    if (c > 0) {
                        const delta = approach ** 2 - a * c;
                        if (delta <= 0) {
                            continue;
                        }
                        time = (approach - Math.sqrt(delta)) / a;
                    }
                    if (time >= frameLength) {
                        continue;
                    }
                    const centerX = elements[o + 1] - (x[i] + time * sx);
                    const centerY = elements[o + 2] - (y[i] + time * sy);
                    const tangentX = centerX * TANGENT_COS - centerY * TANGENT_SIN;
                    const tangentY = centerX * TANGENT_SIN + centerY * TANGENT_COS;
                    const length = Math.sqrt(tangentX * tangentX + tangentY * tangentY);
                    sin = -(tangentY / length);
                    cos = tangentX / length;
                }
                if (time < this.eventTime) {
                    this.eventTime = time;
                    this.eventKind = FLAT_CUSHION;
                    this.eventBall = i;
                    this.eventOther = o / ELEMENT_SIZE;
                    this.eventSin = sin;
                    this.eventCos = cos;
                }
            }
        }

        // SnookrBall.calculateBallCollision
        for (let i = 0; i < count; i++) {
            if (potted[i]) {
                continue;
            }
            const v1x = vx[i];
            const v1y = vy[i];
            for (let j = i + 1; j < count; j++) {
                if (potted[j]) {
                    continue;
                }
                const v2x = vx[j];
                const v2y = vy[j];
                if (v1x === 0 && v1y === 0 && v2x === 0 && v2y === 0) {
                    continue;
                }
                const dx = x[j] - x[i];
                const dy = y[j] - y[i];
                const dvx = v2x - v1x;
                const dvy = v2y - v1y;
                const rSum = radius[i] + radius[j];
                const aDoubled = 2 * (dvx * dvx + dvy * dvy);
                const b = 2 * (dx * dvx + dy * dvy);
                const c = dx * dx + dy * dy - rSum * rSum;
                const delta = b * b - 2 * aDoubled * c;
                const sqrtDelta = delta <= 0 ? -1 : Math.sqrt(delta);
                const candidate = aDoubled ? ((-b - sqrtDelta) / aDoubled) : -1;
                if (sqrtDelta > 0 && aDoubled && candidate > 0 && candidate < frameLength && candidate < this.eventTime) {
                    this.eventTime = candidate;
                    this.eventKind = FLAT_BALLS;
                    this.eventBall = i;
                    this.eventOther = j;
                    this.eventDx = dx;
                    this.eventDy = dy;
                }
            }
        }
    }
}
