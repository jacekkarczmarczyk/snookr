import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import type { SnookrRule } from './SnookrRule';
import type { SnookrShotData } from './SnookrShotData';
import type { Vector } from './Vector';

/**
 * Gap between balls (share of the sum of their radii) still counted as touching: balls stopped by the physics are
 * hardly ever in exact contact, and a gap this small cannot be seen.
 */
export const TOUCHING_TOLERANCE = 0.01;

/**
 * Unpotted balls touching the cue ball.
 */
export function getTouchingBalls(cueBall: SnookrBall, ballSet: SnookrBallSet): SnookrBall[] {
    if (cueBall.isPotted()) {
        return [];
    }

    return ballSet.unpotted().not(cueBall).filter(ball => {
        const contactDistance = ball.getBallRadius() + cueBall.getBallRadius();
        return ball.getPosition().getDistance(cueBall.getPosition()) <= contactDistance * (1 + TOUCHING_TOLERANCE);
    }).map(ball => ball);
}

/**
 * The touching ball the cue ball is played into (moving it is a foul), null when the cue ball is played away.
 */
export function getPushedBall(cueBall: SnookrBall, touchingBalls: SnookrBall[], speed: Vector): SnookrBall | null {
    const cuePosition = cueBall.getPosition();

    return touchingBalls.find(ball => {
        const toBall = cuePosition.createVectorTo(ball.getPosition());
        return toBall.getX() * speed.getX() + toBall.getY() * speed.getY() > 0;
    }) ?? null;
}

/**
 * Called when the balls stop: playing away from a touching ball on without hitting another ball counts as hitting
 * the ball on.
 */
export function applyPlayingAway(rule: SnookrRule, shotData: SnookrShotData): void {
    if (shotData.getFirstTouched() || shotData.getPushedBall()) {
        return;
    }
    const touchingBallOn = shotData.getTouchingBalls().find(ball => rule.isBallOn(ball));
    if (touchingBallOn) {
        shotData.playedAwayFrom(touchingBallOn);
    }
}
