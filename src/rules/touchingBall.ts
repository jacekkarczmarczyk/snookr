import type { Ball, BallCollection, Position } from './ball';
import { distance } from './geometry';
import type { Shot } from './Shot';

/**
 * Gap between balls (share of the sum of their radii) still counted as touching: balls stopped by the physics are
 * hardly ever in exact contact, and a gap this small cannot be seen.
 */
export const TOUCHING_TOLERANCE = 0.01;

/**
 * Unpotted balls touching the cue ball.
 */
export function getTouchingBalls<B extends Ball>(cueBall: B, balls: BallCollection<B>): B[] {
    if (cueBall.isPotted()) {
        return [];
    }

    return balls.map(ball => ball).filter(ball => {
        if (ball === cueBall || ball.isPotted()) {
            return false;
        }
        const contactDistance = ball.getBallRadius() + cueBall.getBallRadius();
        return distance(ball.getPosition(), cueBall.getPosition()) <= contactDistance * (1 + TOUCHING_TOLERANCE);
    });
}

/**
 * The touching ball the cue ball is played into (moving it is a foul), null when the cue ball is played away.
 *
 * @param speed the direction of the shot
 */
export function getPushedBall<B extends Ball>(cueBall: Ball, touchingBalls: B[], speed: Position): B | null {
    const cuePosition = cueBall.getPosition();

    return touchingBalls.find(ball => {
        const toBallX = ball.getPosition().getX() - cuePosition.getX();
        const toBallY = ball.getPosition().getY() - cuePosition.getY();
        return toBallX * speed.getX() + toBallY * speed.getY() > 0;
    }) ?? null;
}

/**
 * Called when the balls stop: playing away from a touching ball on without hitting another ball counts as hitting
 * the ball on.
 */
export function applyPlayingAway(rule: { isBallOn(ball: Ball): boolean }, shotData: Shot): void {
    if (shotData.getFirstTouched() || shotData.getPushedBall()) {
        return;
    }
    const touchingBallOn = shotData.getTouchingBalls().find(ball => rule.isBallOn(ball));
    if (touchingBallOn) {
        shotData.playedAwayFrom(touchingBallOn);
    }
}
