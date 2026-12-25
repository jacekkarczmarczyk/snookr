import { LineSegment } from '../math/LineSegment';
import { Point } from '../math/Point';
import type { TableBall } from './TableBall';
import { TableBallSet } from './TableBallSet';
import { cushionImpact, cushionResult } from './cushionImpact';
import type { Physics } from './Physics';
import { BALL_RESTITUTION, ballFriction, ROLLING_DECELERATION, SIDE_SPIN_DECELERATION, SLIDING_DECELERATION } from './realPhysics';
import { TimeFrameData } from './TimeFrameData';
import { Vector } from '../math/Vector';
import type { ShotEvent } from '../rules';

/**
 * The version of the physics, MAJOR.MINOR (SNKR-195), kept by the records of the matches (src/match/RECORD.md): when the
 * balls of the shots that were possible before go elsewhere (flatPhysics.golden.json shows it), the next MAJOR, and the
 * older records are played no more; when only something new is possible, the next MINOR.
 */
export const PHYSICS_VERSION = '2.0';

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

/**
 * The tangent of a jaw at the contact: the vector to the centre of the arc rotated by -90° (it gives the direction
 * the side spin acts in)
 */
const TANGENT_SIN = Math.sin(-Math.PI / 2);
const TANGENT_COS = Math.cos(-Math.PI / 2);

/** Events in one step of the physics that can only be an endless loop (a collision at the time 0 again and again) */
const MAX_EVENTS_PER_STEP = 10000;

/**
 * The physics of the balls, on flat arrays of numbers: the game on the table (Physics.recalculatePositions, one
 * step) and the simulated shots of Claude (simulateShot, the whole shot) roll the balls by it. No objects in the loop.
 * flatPhysics.golden.json keeps the result of random shots, every number.
 *
 * The spin of a ball is kept as speeds of its surface: the roll speed (ux, uy) of the top relative to the centre (the
 * bottom moves against it) and the speed w of the equator around the vertical axis, + clockwise seen from above. The
 * bottom slides on the cloth with v − u; a ball with u = v rolls.
 */
export class FlatPhysics {
    readonly x: Float64Array;
    readonly y: Float64Array;
    readonly vx: Float64Array;
    readonly vy: Float64Array;
    /** The roll speed (a vector) and the side spin */
    readonly ux: Float64Array;
    readonly uy: Float64Array;
    readonly w: Float64Array;
    readonly potted: Uint8Array;
    /** The reach of every ball (ShotLog.track): min x, max x, min y, max y, from the positions at the start */
    readonly reach: Float64Array;
    /** The events of the shot, in order, FLAT_EVENT_SIZE numbers each */
    readonly events: number[] = [];
    /** The ball the cue ball touched first, -1 for none */
    firstTouched = -1;
    /** How hard the balls hit each other: the change of their speeds added up (the sound of the hits) */
    hitPower = 0;

    private readonly count: number;
    private readonly radius: Float64Array;
    private readonly white: Uint8Array;
    private readonly pots: Float64Array;
    private readonly elements: Float64Array;
    private readonly inside: number;
    /** The height of the nose of the cushions over the centre of the ball, in its radii */
    private readonly nose: number;

    // the first event of the step (findFirstEvent), kept in fields: no object for it
    private eventTime = 0;
    private eventKind = -1;
    private eventBall = 0;
    private eventOther = 0;
    private eventSin = 0;
    private eventCos = 0;
    private eventDx = 0;
    private eventDy = 0;

    /**
     * @param physics the table (the cushions, the pots) and the settings
     * @param balls the balls, as they are (positions, speeds, spins, potted)
     */
    constructor(physics: Physics, balls: readonly TableBall[]) {
        const n = balls.length;
        this.count = n;
        this.x = new Float64Array(n);
        this.y = new Float64Array(n);
        this.vx = new Float64Array(n);
        this.vy = new Float64Array(n);
        this.ux = new Float64Array(n);
        this.uy = new Float64Array(n);
        this.w = new Float64Array(n);
        this.potted = new Uint8Array(n);
        this.reach = new Float64Array(4 * n);
        this.radius = new Float64Array(n);
        this.white = new Uint8Array(n);
        balls.forEach((ball, i) => {
            this.x[i] = ball.getPosition().getX();
            this.y[i] = ball.getPosition().getY();
            this.vx[i] = ball.getSpeed().getX();
            this.vy[i] = ball.getSpeed().getY();
            this.ux[i] = ball.getRollSpeed().getX();
            this.uy[i] = ball.getRollSpeed().getY();
            this.w[i] = ball.getSideSpin();
            this.potted[i] = ball.isPotted() ? 1 : 0;
            this.radius[i] = ball.getBallRadius();
            this.white[i] = ball.getBallType() === 'white' ? 1 : 0;
            this.reach.set([this.x[i], this.x[i], this.y[i], this.y[i]], 4 * i);
        });

        const pots = physics.getTablePots().getPots();
        this.pots = new Float64Array(3 * pots.length);
        pots.forEach((pot, k) => this.pots.set([pot.getCenter().getX(), pot.getCenter().getY(), pot.getRadius()], 3 * k));

        const elements = physics.getTableBoundary().getBoundaryElements();
        this.elements = new Float64Array(ELEMENT_SIZE * elements.length);
        elements.forEach((element, e) => {
            if (element instanceof LineSegment) {
                const w = element.getVector();
                this.elements.set([SEGMENT, element.getP1().getX(), element.getP1().getY(), element.getP2().getX(), element.getP2().getY(), -w.getSin(), w.getCos()], ELEMENT_SIZE * e);
            } else {
                this.elements.set([1, element.getCenter().getX(), element.getCenter().getY(), element.getRadius()], ELEMENT_SIZE * e);
            }
        });
        this.inside = physics.getTableBoundary().getInside();
        this.nose = physics.getSetting('cushionNose');
    }

    /**
     * The state of the balls (the balls given to the constructor) set from the arrays: positions, speeds, spins,
     * pots.
     */
    writeTo(balls: readonly TableBall[]): void {
        const vector = Vector.create();
        balls.forEach((ball, i) => {
            ball.setPosition(Point.create(this.x[i], this.y[i]));
            ball.setSpeed(vector.setX(this.vx[i]).setY(this.vy[i]));
            ball.setRollSpeed(vector.setX(this.ux[i]).setY(this.uy[i]));
            ball.setSideSpin(this.w[i]);
            if (this.potted[i] && !ball.isPotted()) {
                ball.setPotted();
            }
        });
    }

    /**
     * What happened so far, for the rules and the game: the first ball touched, the balls potted, how hard the balls
     * hit each other, the events.
     *
     * @param balls the balls given to the constructor
     */
    frameData(balls: readonly TableBall[]): TimeFrameData {
        const numbers = this.events;
        const events: ShotEvent<TableBall>[] = [];
        for (let k = 0; k < numbers.length; k += FLAT_EVENT_SIZE) {
            const ball = balls[numbers[k + 1]];
            if (numbers[k] === FLAT_POT) {
                events.push({ type: 'pot', ball, pot: numbers[k + 2] });
            } else if (numbers[k] === FLAT_CUSHION) {
                events.push({ type: 'cushion', ball, element: numbers[k + 2], position: Point.create(numbers[k + 3], numbers[k + 4]) });
            } else {
                events.push({ type: 'balls', ball1: ball, ball2: balls[numbers[k + 2]], position1: Point.create(numbers[k + 3], numbers[k + 4]), position2: Point.create(numbers[k + 5], numbers[k + 6]) });
            }
        }
        const potted = new TableBallSet(events.flatMap(event => event.type === 'pot' ? [event.ball] : []));
        return new TimeFrameData(this.firstTouched < 0 ? null : balls[this.firstTouched], potted, this.hitPower, events);
    }

    allStopped(): boolean {
        for (let i = 0; i < this.count; i++) {
            if (this.vx[i] || this.vy[i] || this.ux[i] || this.uy[i]) {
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
     * One step of the physics: the balls roll to the first event (a pot, a cushion, two balls), it changes their
     * speeds, again till the end of the step; then the cloth acts on them. When all have stopped, the side spin
     * left (balls turning on the spot) is gone: the next shot does not wait for it.
     */
    step(frameLength: number): void {
        const { x, y, vx, vy, ux, uy, w, potted, count } = this;
        let timeLeft = frameLength;
        let events = 0;
        do {
            if (++events > MAX_EVENTS_PER_STEP) {
                throw new Error('Endless loop of events in one step of the physics');
            }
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
                ux[i] = 0;
                uy[i] = 0;
                w[i] = 0;
                this.events.push(FLAT_POT, i, this.eventOther, 0, 0, 0, 0);
            } else if (this.eventKind === FLAT_CUSHION) {
                this.events.push(FLAT_CUSHION, i, this.eventOther, x[i], y[i], 0, 0);
                // a little back from the cushion, then the impact, in the frame of the cushion: n into it, t along it
                const back = -0.001 * time;
                x[i] = x[i] + back * vx[i];
                y[i] = y[i] + back * vy[i];
                const side = vx[i] * this.eventSin + vy[i] * this.eventCos > 0 ? 1 : -1;
                const nx = side * this.eventSin;
                const ny = side * this.eventCos;
                cushionImpact(vy[i] * nx - vx[i] * ny, vx[i] * nx + vy[i] * ny, uy[i] * nx - ux[i] * ny, ux[i] * nx + uy[i] * ny, w[i], this.nose);
                vx[i] = cushionResult[1] * nx - cushionResult[0] * ny;
                vy[i] = cushionResult[1] * ny + cushionResult[0] * nx;
                ux[i] = cushionResult[3] * nx - cushionResult[2] * ny;
                uy[i] = cushionResult[3] * ny + cushionResult[2] * nx;
                w[i] = cushionResult[4];
            } else if (this.eventKind === FLAT_BALLS) {
                const j = this.eventOther;
                this.events.push(FLAT_BALLS, i, j, x[i], y[i], x[j], y[j]);
                const dx = this.eventDx + time * (vx[j] - vx[i]);
                const dy = this.eventDy + time * (vy[j] - vy[i]);
                const distance = Math.sqrt(dx * dx + dy * dy);
                this.collide(i, j, dx / distance, dy / distance);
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
        if (this.allStopped()) {
            w.fill(0);
        }
    }

    /**
     * The collision of two equal balls, n from the ball i to the ball j: the speeds along n exchanged but for the part
     * lost, and the friction where they touch. It acts against the slip of the ball i on the ball j (along the
     * tangent t = (−ny, nx) and up) till the slip is gone: it throws the object ball off the line of the centres and
     * gives a part of the spin over. The part of the friction up or down changes the spin only: the cloth holds the
     * balls.
     */
    private collide(i: number, j: number, nx: number, ny: number): void {
        const { vx, vy, ux, uy, w } = this;
        const impulse = (1 + BALL_RESTITUTION) / 2 * ((vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny);
        const slipT = (vy[i] - vy[j]) * nx - (vx[i] - vx[j]) * ny + w[i] + w[j];
        const slipUp = -(ux[i] + ux[j]) * nx - (uy[i] + uy[j]) * ny;
        const slip = Math.sqrt(slipT * slipT + slipUp * slipUp);
        // an impulse f changes the slip by 7/2 f at each of the balls
        const friction = slip > 0 ? Math.min(ballFriction(slip) * impulse, slip / 7) / slip : 0;
        const frictionT = friction * slipT;
        const frictionUp = friction * slipUp;

        const changeX = -impulse * nx + frictionT * ny;
        const changeY = -impulse * ny - frictionT * nx;
        vx[i] += changeX;
        vy[i] += changeY;
        vx[j] -= changeX;
        vy[j] -= changeY;
        w[i] -= 2.5 * frictionT;
        w[j] -= 2.5 * frictionT;
        ux[i] += 2.5 * frictionUp * nx;
        uy[i] += 2.5 * frictionUp * ny;
        ux[j] += 2.5 * frictionUp * nx;
        uy[j] += 2.5 * frictionUp * ny;
        this.hitPower += 2 * Math.sqrt(changeX * changeX + changeY * changeY);
    }

    /**
     * The cloth for the time. A ball sliding on it (the slip s = v − u): the friction acts against the slip, always in
     * the same direction till the ball rolls (so a ball sliding askew goes along a parabola), takes a from the speed
     * and gives 5/2 a to the roll speed; the slip is gone when it lost 7/2 a. Then the ball rolls, slowed by the
     * rolling resistance: the same loss of speed at every speed. The side spin wears off by itself.
     */
    private slowDown(time: number): void {
        const { vx, vy, ux, uy, w, potted, count } = this;
        for (let i = 0; i < count; i++) {
            if (potted[i]) {
                continue;
            }
            w[i] = Math.sign(w[i]) * Math.max(0, Math.abs(w[i]) - SIDE_SPIN_DECELERATION * time);

            let rolling = time;
            const sx = vx[i] - ux[i];
            const sy = vy[i] - uy[i];
            const slip = Math.sqrt(sx * sx + sy * sy);
            if (slip > 0) {
                const slidingTime = slip / (3.5 * SLIDING_DECELERATION);
                if (slidingTime > time) {
                    const change = SLIDING_DECELERATION * time / slip;
                    vx[i] -= change * sx;
                    vy[i] -= change * sy;
                    ux[i] += 2.5 * change * sx;
                    uy[i] += 2.5 * change * sy;
                    continue;
                }
                vx[i] -= sx / 3.5;
                vy[i] -= sy / 3.5;
                rolling = time - slidingTime;
            }
            const speed = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
            const loss = ROLLING_DECELERATION * rolling;
            const scale = speed > loss ? 1 - loss / speed : 0;
            vx[i] *= scale;
            vy[i] *= scale;
            ux[i] = vx[i];
            uy[i] = vy[i];
        }
    }

    /**
     * The first event within the time: the pots, the cushions, then two balls; the earliest wins, the first found of
     * the same time.
     */
    private findFirstEvent(frameLength: number): void {
        const { x, y, vx, vy, potted, count, radius, pots, elements, inside } = this;
        this.eventTime = frameLength;
        this.eventKind = -1;

        // a pot: the centre of the ball enters the circle of the pot (the first crossing within the time)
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

        // a cushion: a straight one in the frame of it turned along the x axis (inside: the side the table is on), a
        // rounded jaw of a pocket as the circle of the arc hit from outside. A cushion stops only a ball moving
        // towards it; a ball already overlapping it is stopped at once when moving into it and goes free when moving
        // back onto the table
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
                    // a ball whose centre is further than its radius past the line does not touch the cushion: it is
                    // on the other side (the line of a short cushion of a pocket crosses the table)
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

        // two balls: |(p2 + v2 t) - (p1 + v1 t)| = r1 + r2, the first root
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
                if (b >= 0) {
                    continue;
                }
                // balls already touching or overlapping a little (a rack laid by hand) hit each other at once when
                // moving into each other, or one would go through the other
                let candidate = 0;
                if (c > 0) {
                    const delta = b * b - 2 * aDoubled * c;
                    if (delta <= 0) {
                        continue;
                    }
                    candidate = (-b - Math.sqrt(delta)) / aDoubled;
                }
                if (candidate < frameLength && candidate < this.eventTime) {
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
