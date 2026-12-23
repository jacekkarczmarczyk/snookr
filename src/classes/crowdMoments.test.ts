import { describe, expect, it } from 'vitest';
import type { PocketMouth } from '../claude/pocketAim';
import { hasCleanPot, isGoodSafety, isOffCushion, NearMiss } from './crowdMoments';
import type { ShotEvent } from '../rules/ShotLog';
import { ShotRecorder } from '../rules';
import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import type { BallType } from './SnookrBall';
import { Vector } from './Vector';

/** A pocket in the cushion x = 0, its jaws at y = 47 and y = 53 (the tips rounded with 0.5); balls of radius 1 */
const MOUTH: PocketMouth = { from: { x: -0.5, y: 46.5 }, to: { x: -0.5, y: 53.5 }, radius: 0.5 };

const ball = (type: BallType, x: number, y: number) => new SnookrBall(1, type, Point.create(x, y));
const rolling = (x: number, y: number) => ball('red', x, y).setSpeed(Vector.create(1, 0));

describe('a pot missed by a fraction (SNKR-120)', () => {
    it('the ball comes out of the jaws: told once it is away from the pocket', () => {
        const nearMiss = new NearMiss([MOUTH]);
        const red = rolling(3, 50);
        expect(nearMiss.step(red, [])).toBe(false);
        red.setPosition(Point.create(0.4, 47.7));
        expect(nearMiss.step(red, [{ x: 0.4, y: 47.7 }])).toBe(false);
        red.setPosition(Point.create(9, 55));
        expect(nearMiss.step(red, [])).toBe(true);
        expect(nearMiss.step(red, [])).toBe(false);
    });

    it('the ball rattles and drops: no miss', () => {
        const nearMiss = new NearMiss([MOUTH]);
        const red = rolling(0.4, 47.7);
        expect(nearMiss.step(red, [{ x: 0.4, y: 47.7 }])).toBe(false);
        expect(nearMiss.step(red.setPotted(), [])).toBe(false);
    });

    it('the ball stops in the mouth without a cushion', () => {
        expect(new NearMiss([MOUTH]).step(ball('red', 0.5, 50), [])).toBe(true);
    });

    it('beside the mouth by a fraction, not an ordinary miss', () => {
        const missAt = (y: number) => {
            const nearMiss = new NearMiss([MOUTH]);
            nearMiss.step(rolling(1, y), [{ x: 1, y }]);
            return nearMiss.step(rolling(12, y), []);
        };
        expect(missAt(46)).toBe(true);
        expect(missAt(42)).toBe(false);
    });

    it('only the first cushion of the ball: later it only happens to come to a pocket', () => {
        const nearMiss = new NearMiss([MOUTH]);
        nearMiss.step(rolling(1, 20), [{ x: 1, y: 20 }]);
        nearMiss.step(rolling(0.4, 47.7), [{ x: 0.4, y: 47.7 }]);
        expect(nearMiss.step(rolling(12, 50), [])).toBe(false);
    });
});

describe('the way out of a snooker (SNKR-120)', () => {
    const cueBall = ball('white', 40, 50);
    const red = ball('red', 20, 50);
    const at = Point.create(0, 0);
    const cushion = (which: SnookrBall): ShotEvent<SnookrBall> => ({ type: 'cushion', ball: which, element: 0, position: at });
    const hit: ShotEvent<SnookrBall> = { type: 'balls', ball1: cueBall, ball2: red, position1: at, position2: at };
    const shot = (...events: ShotEvent<SnookrBall>[]) => {
        const recorder = new ShotRecorder<SnookrBall>([], null);
        recorder.getLog().add(events);
        return isOffCushion(recorder);
    };

    it('is the first ball hit off a cushion, not a cushion after the hit, nor no ball hit', () => {
        expect(shot(cushion(cueBall), hit)).toBe(true);
        expect(shot(cushion(cueBall), cushion(cueBall), hit, cushion(red))).toBe(true);
        expect(shot(hit, cushion(cueBall), cushion(red))).toBe(false);
        expect(shot(cushion(cueBall))).toBe(false);
    });
});

describe('a good safety (SNKR-120)', () => {
    const cueBall = ball('white', 40, 50);
    const red = ball('red', 20, 50);
    const between = ball('blue', 30, 50);
    const aside = ball('blue', 30, 80);
    const safety = (balls: SnookrBall[], called: boolean, mouths = [MOUTH]) => isGoodSafety({ cueBall, balls: [cueBall, ...balls], ballsOn: [red], mouths, called });

    it('the other player is snookered', () => {
        expect(safety([red, between], false)).toBe(true);
        expect(safety([red, aside], false)).toBe(false);
    });

    it('no clean pot left: only after a called safety', () => {
        // a ball before the pocket
        const guard = ball('blue', 5, 50);
        expect(hasCleanPot(cueBall, [cueBall, red, aside], [red], [MOUTH])).toBe(true);
        expect(hasCleanPot(cueBall, [cueBall, red, guard], [red], [MOUTH])).toBe(false);
        expect(safety([red, guard], true)).toBe(true);
        expect(safety([red, guard], false)).toBe(false);
        expect(safety([red, aside], true)).toBe(false);
    });

    it('no ball on: nothing to applaud', () => {
        expect(isGoodSafety({ cueBall, balls: [cueBall], ballsOn: [], mouths: [MOUTH], called: true })).toBe(false);
    });
});
