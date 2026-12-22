import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import type { BallCollision, Collision } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import type { ShotEvent } from '../rules';
import { ROLLING_DECELERATION } from './snookrRealPhysics';
import type { SnookrTableBoundary } from './SnookrTableBoundary';
import type { SnookrTablePots } from './SnookrTablePots';
import { SnookrTimeFrameData } from './SnookrTimeFrameData';
import { Vector } from './Vector';

export interface PhysicsSettings {
    ballCollisionRatio: number;
    forwardSpinLinearSlowdownRatio: number;
    sideSpinLinearSlowdownRatio: number;
    slowdownBreaker: number;
    slowdownRatio: number;
    maxShotPower: number;
    forwardSpinScale: number;
    sideSpinScale: number;
}

type PhysicsEvent =
    | { eventTime: number; eventType: 'end' }
    | { eventTime: number; eventType: 'pot'; ball: SnookrBall; pot: number }
    | { eventTime: number; eventType: 'cushion'; ball: SnookrBall; collision: Collision; element: number }
    | { eventTime: number; eventType: 'balls'; ball1: SnookrBall; ball2: SnookrBall; collision: BallCollision };

export class SnookrPhysics {
    private settings!: PhysicsSettings;

    constructor(
        private readonly tableBoundary: SnookrTableBoundary,
        private readonly tablePots: SnookrTablePots,
        settings: Partial<PhysicsSettings>,
    ) {
        this.setSettings(settings);
    }

    setSettings(settings: Partial<PhysicsSettings>): this {
        this.settings = Object.assign({}, {
            ballCollisionRatio: 0,
            forwardSpinLinearSlowdownRatio: 0.03,
            sideSpinLinearSlowdownRatio: 0.001,
            slowdownBreaker: 200,
            slowdownRatio: 0.99,
            maxShotPower: 5,
            forwardSpinScale: 0.5,
            sideSpinScale: 1 / 15
        }, settings);
        return this;
    }

    getSetting<K extends keyof PhysicsSettings>(name: K): PhysicsSettings[K] {
        return this.settings[name];
    }

    getFirstEvent(ballSet: SnookrBallSet, frameLength: number): PhysicsEvent {
        const tableBoundary = this.tableBoundary;
        const tablePots = this.tablePots;
        let firstEvent: PhysicsEvent = {
            eventTime: frameLength,
            eventType: 'end'
        };

        // Check whether any ball was pocketed
        //
        ballSet.forEach(function (ball) {
            tablePots.getPots().forEach(function (pot, index) {
                const potTime = pot.calculatePot(ball, frameLength);
                if (potTime !== null && potTime < firstEvent.eventTime) {
                    firstEvent = {
                        eventTime: potTime,
                        eventType: 'pot',
                        ball,
                        pot: index
                    };
                }
            });
        });

        // Check whether any ball hits the cushion
        //
        ballSet.forEach(function (ball) {
            const touch = tableBoundary.calculateBoundaryTouch(ball, frameLength);
            if (touch !== null && touch.collision.getCollisionTime() < firstEvent.eventTime) {
                firstEvent = {
                    eventTime: touch.collision.getCollisionTime(),
                    eventType: 'cushion',
                    ball,
                    collision: touch.collision,
                    element: touch.element
                };
            }
        });

        // Check whether any two balls hit each other
        //
        ballSet.forEach(function (ball1, i) {
            ballSet.forEach(function (ball2, j) {
                if (j <= i) {
                    return;
                }

                if (ball1.getSpeed().getX() === 0 && ball1.getSpeed().getY() === 0 && ball2.getSpeed().getX() === 0 && ball2.getSpeed().getY() === 0) {
                    return;
                }

                const collision = ball1.calculateBallCollision(ball2, frameLength);
                if (collision !== null && collision.getCollisionTime() < firstEvent.eventTime) {
                    firstEvent = {
                        eventTime: collision.getCollisionTime(),
                        eventType: 'balls',
                        collision,
                        ball1,
                        ball2
                    };
                }
            });
        });

        return firstEvent;
    }

    recalculatePositions(ballSet: SnookrBallSet, frameLength: number): SnookrTimeFrameData {
        let ballHitsBallPower = 0.0;
        let firstTouched: SnookrBall | null = null;
        const ballsPotted: SnookrBall[] = [];
        const events: ShotEvent<SnookrBall>[] = [];
        let ballsUnpotted = ballSet.unpotted();
        let timeLeft = frameLength;

        do {
            const firstEvent = this.getFirstEvent(ballsUnpotted, timeLeft);

            ballsUnpotted.forEach(ball => ball.setPosition(ball.getPosition().translate(ball.getSpeed(), firstEvent.eventTime)));

            if (firstEvent.eventType === 'pot') {
                firstEvent.ball.setPotted();
                ballsPotted.push(firstEvent.ball);
                ballsUnpotted = ballSet.unpotted();
                events.push({ type: 'pot', ball: firstEvent.ball, pot: firstEvent.pot });
            } else if (firstEvent.eventType === 'cushion') {
                events.push({ type: 'cushion', ball: firstEvent.ball, element: firstEvent.element, position: firstEvent.ball.getPosition() });
                firstEvent.ball.setPosition(firstEvent.ball.getPosition().translate(firstEvent.ball.getSpeed(), -0.001 * firstEvent.collision.getCollisionTime()));
                firstEvent.ball.setSpeed(firstEvent.collision.getCollisionSpeed());
                firstEvent.ball.setForwardSpin(Vector.create());
                firstEvent.ball.setSideSpin(0);
            } else if (firstEvent.eventType === 'balls') {
                events.push({ type: 'balls', ball1: firstEvent.ball1, ball2: firstEvent.ball2, position1: firstEvent.ball1.getPosition(), position2: firstEvent.ball2.getPosition() });
                firstEvent.ball1.setSpeed(firstEvent.collision.getCollisionSpeed(firstEvent.ball1));
                firstEvent.ball2.setSpeed(firstEvent.collision.getCollisionSpeed(firstEvent.ball2));

                if (!firstTouched) {
                    if (firstEvent.ball1.getBallType() === 'white') {
                        firstTouched = firstEvent.ball2;
                    } else if (firstEvent.ball2.getBallType() === 'white') {
                        firstTouched = firstEvent.ball1;
                    }
                }

                ballHitsBallPower = ballHitsBallPower + firstEvent.collision.getCollisionPower();
            }

            timeLeft -= firstEvent.eventTime;
        } while (timeLeft > 0);

        ballsUnpotted.forEach(ball => this.slowDown(ball, frameLength));

        return new SnookrTimeFrameData(firstTouched, new SnookrBallSet(ballsPotted), ballHitsBallPower, events);
    }

    slowDown(ball: SnookrBall, timeDiff: number): SnookrBall {
        const forwardSpin = ball.getForwardSpin();
        const forwardSpinLength = forwardSpin.getLength();
        const forwardSpinToBall = forwardSpinLength > this.getSetting('forwardSpinLinearSlowdownRatio') ? forwardSpin.clone().scale(this.getSetting('forwardSpinLinearSlowdownRatio')) : forwardSpin;
        const forwardSpinLeft = forwardSpin.subtract(forwardSpinToBall);

        const sideSpin = Math.sign(ball.getSideSpin()) * Math.max(0, Math.abs(ball.getSideSpin()) - this.getSetting('sideSpinLinearSlowdownRatio'));

        // the rolling resistance: the same loss of speed at every speed (slowdownRatio and slowdownBreaker of the
        // settings are no longer used)
        const speedLength = ball.getSpeed().getLength();
        const scale = speedLength > ROLLING_DECELERATION * timeDiff ? 1 - ROLLING_DECELERATION * timeDiff / speedLength : 0;

        ball.getSpeed().scale(scale).add(forwardSpinToBall);
        ball.setForwardSpin(forwardSpinLeft);
        ball.setSideSpin(sideSpin);
        return ball;
    }

    static testCollisions1(): void {
        const centerBall = new SnookrBall(0.5, 'black', Point.create());

        for (let i = 0; i < 12; i++) {
            for (let j = 0; j < 12; j++) {
                const position = Vector.create(1.001, 0).rotate(i * Math.PI / 6).toPoint();
                const speed = Vector.create(1.4, 0).rotate(j * Math.PI / 6);
                const sideBall = SnookrBall.create(0.5, 'white', position);
                sideBall.setSpeed(speed);
                centerBall.calculateBallCollision(sideBall, 1);
            }
        }
    }

    static testCollisions2(): void {
        const centerBall = new SnookrBall(0.5, 'black', Point.create());
        for (let i = 0; i < 3; i++) {
            const position = Vector.create(1.001, 0).rotate((i - 1) * 0.1).toPoint();
            const speed = Vector.create(-1, 0);
            const sideBall = SnookrBall.create(0.5, 'white', position);
            sideBall.setSpeed(speed);
            centerBall.calculateBallCollision(sideBall, 1);
        }
    }
}
