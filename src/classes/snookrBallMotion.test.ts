import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import { cushionImpact, cushionResult } from './snookrCushionImpact';
import { FlatPhysics } from './snookrFlatPhysics';
import { SnookrPhysics } from './SnookrPhysics';
import { METRES_PER_UNIT, speedToUnits, SPIN_TO_SPEED } from './snookrRealPhysics';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import { SnookrTablePots } from './SnookrTablePots';
import { Vector } from './Vector';

/** An endless cloth: no cushions, no pots; the speeds in m/s, the places in radii of a ball */
const CLOTH = new SnookrPhysics(new SnookrTableBoundary(), new SnookrTablePots(), {});
const FULL_SPIN = SPIN_TO_SPEED;
const RAD = Math.PI / 180;

interface Shot {
    speed: number;
    /** The roll speed as a part of the speed: 0 stun, 1 rolling, FULL_SPIN / −FULL_SPIN the most top / bottom */
    roll?: number;
    /** The side spin as a part of the speed, + clockwise (left) */
    side?: number;
    /** The roll speed across the line of the shot, as a part of the speed */
    across?: number;
}

/** The cue ball at (0, 0) played along the x axis; the object ball where the cut says, the gap away along the line */
function play({ speed, roll = 0, side = 0, across = 0 }: Shot, object?: { cut: number; gap?: number }): FlatPhysics {
    const v = speedToUnits(speed);
    const white = new SnookrBall(1, 'white', Point.create(0, 0));
    white.setSpeed(Vector.create(v, 0)).setRollSpeed(Vector.create(roll * v, across * v)).setSideSpin(side * v);
    const balls = [white];
    if (object) {
        balls.push(new SnookrBall(1, 'red', Point.create((object.gap ?? 0.001) + 2 * Math.cos(object.cut * RAD), 2 * Math.sin(object.cut * RAD))));
    }
    return new FlatPhysics(CLOTH, balls);
}

function run(flat: FlatPhysics, steps = 100000): FlatPhysics {
    for (let k = 0; k < steps && !flat.allStopped(); k++) {
        flat.step(1);
    }
    return flat;
}

const angleOf = (x: number, y: number) => Math.atan2(y, x) / RAD;

/** The direction of the object ball right after the collision, off the line of the centres (degrees) */
function throwOf(shot: Shot, cut: number): number {
    const flat = play(shot, { cut });
    flat.step(1);
    return angleOf(flat.vx[1], flat.vy[1]) - cut;
}

function energy({ vx, vy, ux, uy, w }: FlatPhysics): number {
    return vx.reduce((sum, _, i) => sum + vx[i] ** 2 + vy[i] ** 2 + 2 / 5 * (ux[i] ** 2 + uy[i] ** 2 + w[i] ** 2), 0);
}

describe('sliding and rolling', () => {
    it.each([{ roll: 0, left: 5 / 7 }, { roll: 1, left: 1 }, { roll: -FULL_SPIN, left: 5 / 7 - 2 / 7 * FULL_SPIN }])('a ball with the roll $roll rolls with $left of its speed', ({ roll, left }) => {
        const flat = play({ speed: 2, roll });
        let steps = 0;
        while (flat.vx[0] !== flat.ux[0]) {
            flat.step(1);
            steps++;
        }
        // a little less: the rolling resistance of the rest of the last step
        expect(flat.vx[0] / speedToUnits(2)).toBeCloseTo(left, 2);
        expect(steps).toBeLessThan(200);
    });

    it('a roll across the line bends the path (swerve)', () => {
        const flat = run(play({ speed: 1.5, across: 0.4 }));
        expect(flat.y[0]).toBeGreaterThan(1);
        expect(run(play({ speed: 1.5 })).y[0]).toBe(0);
    });

    it('the side spin alone does not move a ball', () => {
        expect(run(play({ speed: 1.5, side: 1 })).x[0]).toBe(run(play({ speed: 1.5 })).x[0]);
    });
});

describe('the cue ball after a full hit', () => {
    const cueBallX = (shot: Shot, gap?: number) => run(play(shot, { cut: 0, gap })).x[0] - (gap ?? 0);

    it('stops without spin, follows with top spin, comes back with bottom spin', () => {
        expect(Math.abs(cueBallX({ speed: 2 }))).toBeLessThan(1);
        expect(cueBallX({ speed: 2, roll: FULL_SPIN })).toBeGreaterThan(5);
        expect(cueBallX({ speed: 2, roll: -FULL_SPIN })).toBeLessThan(-5);
    });

    it('comes back further after a harder shot and less from further away', () => {
        expect(cueBallX({ speed: 4, roll: -FULL_SPIN })).toBeLessThan(3 * cueBallX({ speed: 2, roll: -FULL_SPIN }));
        expect(cueBallX({ speed: 3, roll: -FULL_SPIN }, 40)).toBeGreaterThan(cueBallX({ speed: 3, roll: -FULL_SPIN }));
    });

    it('a stun shot from far away rolls by then and follows', () => {
        expect(cueBallX({ speed: 1.5 }, 80)).toBeGreaterThan(1);
    });
});

describe('balls touching or overlapping a little', () => {
    it.each([0, -0.001, -0.01])('the gap %d: the ball hits the other one, does not go through it', (gap) => {
        const flat = play({ speed: 2 }, { cut: 0, gap });
        flat.step(1);
        expect(flat.vx[1]).toBeGreaterThan(0.9 * speedToUnits(2));
        run(flat);
        expect(flat.x[1] - flat.x[0]).toBeGreaterThan(2);
    });

    it('moving away from each other they are free', () => {
        const flat = play({ speed: 2 }, { cut: 180, gap: 0.01 });
        run(flat);
        expect(flat.vx[1]).toBe(0);
        expect(flat.events).toEqual([]);
    });
});

describe('the cue ball after a cut', () => {
    // the 30° rule: a rolling cue ball hitting a ball between a quarter and three quarters full goes about 30° off
    it.each([20, 30, 40])('rolling, cut %d°: about 30° off its line', (cut) => {
        const flat = play({ speed: 2.5, roll: 1 }, { cut });
        run(flat, 1);
        while (flat.vx[0] !== flat.ux[0]) {
            flat.step(1);
        }
        const off = -angleOf(flat.vx[0], flat.vy[0]);
        expect(off).toBeGreaterThan(25);
        expect(off).toBeLessThan(37);
    });

    it('leaves along the tangent, then its path bends forward, further on after a harder shot', () => {
        const bend = (speed: number) => {
            const flat = play({ speed, roll: 1 }, { cut: 45 });
            flat.step(1);
            const start = -angleOf(flat.vx[0], flat.vy[0]);
            while (flat.vx[0] !== flat.ux[0]) {
                flat.step(1);
            }
            return { start, end: -angleOf(flat.vx[0], flat.vy[0]), distance: Math.hypot(flat.x[0], flat.y[0]) };
        };
        const soft = bend(1.5);
        const hard = bend(3);
        expect(soft.start).toBeGreaterThan(40);
        expect(soft.end).toBeLessThan(35);
        expect(hard.distance).toBeGreaterThan(3 * soft.distance);
    });
});

describe('throw', () => {
    it('a cut throws the object ball towards the line of the shot, a hard one less', () => {
        const soft = throwOf({ speed: 1 }, 30);
        expect(soft).toBeLessThan(-2);
        expect(soft).toBeGreaterThan(-7);
        expect(Math.abs(throwOf({ speed: 5 }, 30))).toBeLessThan(Math.abs(soft) / 2);
    });

    it('the side spin throws the object ball the other way and turns it the other way', () => {
        // left side spin (clockwise, + here) throws the object ball to the right of the shot: y grows to the right
        const flat = play({ speed: 1, side: 0.5 }, { cut: 0 });
        flat.step(1);
        expect(flat.vy[1]).toBeGreaterThan(0);
        expect(flat.w[1]).toBeLessThan(0);
        expect(angleOf(flat.vx[1], flat.vy[1])).toBeGreaterThan(1);
        expect(angleOf(flat.vx[1], flat.vy[1])).toBeLessThan(7);
    });
});

describe('cushions', () => {
    const NOSE = CLOTH.getSetting('cushionNose');
    /** The rebound of a rolling ball: the angle from the normal at once and when it rolls again, the speed left */
    const bounce = (speed: number, angle: number, side = 0) => {
        const v = speedToUnits(speed);
        const along = v * Math.sin(angle * RAD);
        const into = v * Math.cos(angle * RAD);
        cushionImpact(along, into, along, into, side * v, NOSE);
        const [vt, vn, ut, un] = cushionResult;
        const rollT = (5 * vt + 2 * ut) / 7;
        const rollN = -(5 * vn + 2 * un) / 7;
        return { at: Math.atan2(vt, -vn) / RAD, rolling: Math.atan2(rollT, rollN) / RAD, speed: Math.hypot(rollT, rollN) / v };
    };

    it('straight in and out, with 55 – 75 % of the speed, less after a hard hit', () => {
        const soft = bounce(1, 0);
        expect(soft.at).toBeCloseTo(0, 6);
        expect(soft.speed).toBeGreaterThan(0.55);
        expect(soft.speed).toBeLessThan(0.75);
        expect(bounce(6, 0).speed).toBeLessThan(soft.speed - 0.05);
    });

    it('running side widens the rebound, check side shortens it; straight in it goes to the side of the spin', () => {
        expect(bounce(1.5, 45, -1).at).toBeGreaterThan(bounce(1.5, 45).at + 8);
        expect(bounce(1.5, 45, 1).at).toBeLessThan(bounce(1.5, 45).at - 5);
        expect(bounce(1.5, 0, -1).at).toBeGreaterThan(12);
        expect(bounce(1.5, 0, 1).at).toBeCloseTo(-bounce(1.5, 0, -1).at, 6);
    });

    it('after a hard shot the ball goes shorter: it bends to the wide angle only further on', () => {
        // the place of the ball 40 radii from the cushion
        const along = (speed: number) => {
            const v = speedToUnits(speed) * Math.SQRT1_2;
            cushionImpact(v, v, v, v, 0, NOSE);
            const ball = new SnookrBall(1, 'white', Point.create(0, 0));
            ball.setSpeed(Vector.create(-cushionResult[1], cushionResult[0])).setRollSpeed(Vector.create(-cushionResult[3], cushionResult[2]));
            const flat = new FlatPhysics(CLOTH, [ball]);
            while (flat.x[0] < 40) {
                flat.step(1);
            }
            return flat.y[0] / flat.x[0];
        };
        expect(along(6)).toBeLessThan(along(3));
        expect(along(3)).toBeLessThan(along(1.5));
    });

    it('the steps of the impact are fine enough: no energy comes out of it, whatever the spin', () => {
        for (let k = 0; k < 500; k++) {
            const [vt, vn, ut, un, w] = [Math.sin(k), 0.05 + Math.abs(Math.cos(3 * k)), Math.sin(5 * k), Math.cos(7 * k), Math.sin(11 * k)];
            cushionImpact(vt, vn, ut, un, w, k % 2 ? NOSE : 0.28);
            const [a, b, c, d, e] = cushionResult;
            expect(b).toBeLessThan(0);
            expect(a * a + b * b + 0.4 * (c * c + d * d + e * e)).toBeLessThanOrEqual(vt * vt + vn * vn + 0.4 * (ut * ut + un * un + w * w));
        }
    });
});

describe('the whole', () => {
    it('no step adds energy', () => {
        const flat = play({ speed: 5, roll: FULL_SPIN, side: 0.7, across: -0.2 }, { cut: 25, gap: 10 });
        let before = energy(flat);
        while (!flat.allStopped()) {
            flat.step(1);
            const after = energy(flat);
            expect(after).toBeLessThanOrEqual(before * (1 + 1e-12));
            before = after;
        }
    });

    it('a mirrored shot goes along a mirrored path', () => {
        const left = run(play({ speed: 3, roll: -0.6, side: 0.8, across: 0.1 }, { cut: 30, gap: 15 }));
        const right = run(play({ speed: 3, roll: -0.6, side: -0.8, across: -0.1 }, { cut: -30, gap: 15 }));
        [0, 1].forEach((i) => {
            expect(right.x[i]).toBeCloseTo(left.x[i], 6);
            expect(right.y[i]).toBeCloseTo(-left.y[i], 6);
        });
    });

    it('a real speed: a stun shot of 1 m/s rolls about 2.9 m', () => {
        // sliding (v² − (5/7 v)²) / (2 · 0.2 g), then rolling (5/7 v)² / (2 · 0.01 g)
        expect(run(play({ speed: 1 })).x[0] * METRES_PER_UNIT).toBeCloseTo((1 - 25 / 49) / (0.4 * 9.81) + 25 / 49 / (0.02 * 9.81), 1);
    });
});
