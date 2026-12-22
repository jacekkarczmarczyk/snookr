import type { Ball, BallColor, BallType } from '../ball';
import { BallSet } from '../BallSet';
import { getNominated, isBallOn, isBallOnHitFirst } from './ballOn';
import type { SnookerBallOn, SnookerShot } from './ballOn';

export const COLOR_VALUES: Readonly<Record<BallColor, number>> = {
    red: 1,
    yellow: 2,
    green: 3,
    brown: 4,
    blue: 5,
    pink: 6,
    black: 7,
};

/** The lowest penalty of a foul (WPBSA S3 R11) */
export const MIN_FOUL = 4;

function typeOf(ball: Ball | BallType): BallType {
    return typeof ball === 'string' ? ball : ball.getBallType();
}

/**
 * The value of a red or a colour.
 */
export function colorValue(ball: Ball | BallType): number {
    const value = COLOR_VALUES[typeOf(ball) as BallColor];
    if (value === undefined) {
        throw new Error('Invalid ball type');
    }
    return value;
}

/**
 * The penalty of a foul on the ball (negative): its value, at least four; four for the cue ball.
 */
export function foulValue(ball: Ball | BallType): number {
    const type = typeOf(ball);
    return type === 'white' ? -MIN_FOUL : Math.min(-MIN_FOUL, -colorValue(type));
}

/**
 * The penalty of a foul on the ball on (negative), e.g. when the cue ball hits nothing: after a red the value of the
 * nominated colour, four when no colour was nominated nor hit first.
 */
export function ballOnFoulValue(ballOn: SnookerBallOn, shotData: SnookerShot): number {
    switch (ballOn.kind) {
        case 'red':
            return foulValue('red');
        case 'anyColor': {
            const nominated = getNominated(ballOn, shotData);
            return nominated && isBallOn(ballOn, nominated) ? foulValue(nominated) : -MIN_FOUL;
        }
        case 'color':
        case 'freeBall':
            return foulValue(ballOn.color);
    }
}

/**
 * The points of a red or of the colour in sequence: the ball on hit first and potted scores; another ball hit first
 * or potted - the value of the ball on or of the ball concerned, whichever is higher (WPBSA S3 R11).
 */
function colorPoints(color: BallColor, shotData: SnookerShot): number[] {
    const points: number[] = [];
    const first = shotData.getFirstTouched();
    if (!first) {
        points.push(foulValue(color));
    } else if (first.getBallType() !== color) {
        points.push(foulValue(color), foulValue(first));
    }
    shotData.getBallsPotted().forEach(potted => {
        if (potted.getBallType() === color) {
            points.push(colorValue(potted));
        } else {
            points.push(foulValue(color), foulValue(potted));
        }
    });
    return points;
}

/**
 * WPBSA S3 R11: the cue ball hits first a ball other than the nominated colour - the value of the nominated colour
 * or of the ball hit, whichever is higher (b)(iv); no ball hit - the value of the ball on (a)(vi); a ball other than
 * the nominated one potted - the higher of the two (b)(iii).
 */
function anyColorPoints(ballOn: SnookerBallOn, shotData: SnookerShot): number[] {
    const points: number[] = [];
    const first = shotData.getFirstTouched();
    const nominated = getNominated(ballOn, shotData);
    const nominatedFoul = ballOnFoulValue(ballOn, shotData);

    if (!first) {
        points.push(nominatedFoul);
    } else if (!isBallOnHitFirst(ballOn, shotData)) {
        points.push(foulValue(first), nominatedFoul);
    }
    // WPBSA S3 R11(a)(ix): the value of the ball on
    if (shotData.snookeredBehindNominated) {
        points.push(nominatedFoul);
    }
    shotData.getBallsPotted().forEach(potted => {
        if (potted === nominated) {
            points.push(colorValue(potted));
        } else {
            points.push(nominatedFoul, foulValue(potted));
        }
    });
    return points;
}

function freeBallPoints(ballOn: SnookerBallOn & { kind: 'freeBall' }, shotData: SnookerShot): number[] {
    const { color } = ballOn;
    const first = shotData.getFirstTouched();
    const nominated = getNominated(ballOn, shotData) ?? first;
    const points = first ? [] : [foulValue(color)];

    if (first && !isBallOnHitFirst(ballOn, shotData)) {
        // WPBSA S3 R11(b)(iv): the value of the ball on or of the ball hit, whichever is higher
        points.push(foulValue(first), foulValue(color));
    }
    if (shotData.snookeredBehindNominated) {
        points.push(foulValue(color));
    }

    // WPBSA S3 R12(c), (d), (e): the ball on potted is scored, also after the free ball was hit first; the free ball
    // potted is scored as the ball on, but not together with a colour on (with Reds on each ball counts)
    const ballOnPotted = isFreeBallOnPotted(color, shotData);
    shotData.getBallsPotted().forEach(potted => {
        if (potted.getBallType() === color) {
            points.push(colorValue(color));
        } else if (potted !== nominated) {
            points.push(foulValue(potted), foulValue(color));
        } else if (color === 'red' || !ballOnPotted) {
            points.push(colorValue(color));
        }
    });
    return points;
}

/**
 * On a free ball: whether the ball on itself was potted.
 */
export function isFreeBallOnPotted(color: BallColor, shotData: SnookerShot): boolean {
    return shotData.getBallsPotted().some(ball => ball.getBallType() === color);
}

function pointsOf(ballOn: SnookerBallOn, shotData: SnookerShot): number[] {
    switch (ballOn.kind) {
        case 'red':
            return colorPoints('red', shotData);
        case 'color':
            return colorPoints(ballOn.color, shotData);
        case 'anyColor':
            return anyColorPoints(ballOn, shotData);
        case 'freeBall':
            return freeBallPoints(ballOn, shotData);
    }
}

/**
 * The points of the shot: the score (positive) or the penalty (negative, the highest of the fouls). Moving the ball
 * touching the cue ball: the value of the ball on or of the touching ball, whichever is higher (WPBSA S3 R8(b)).
 */
export function getPoints(ballOn: SnookerBallOn, shotData: SnookerShot): number {
    const pushed = shotData.getPushedBall();
    const points = [...pointsOf(ballOn, shotData), ...(pushed ? [ballOnFoulValue(ballOn, shotData), foulValue(pushed)] : [])];
    return Math.min(0, ...points.filter(x => x < 0)) || points.reduce((sum, item) => sum + item, 0);
}

/**
 * The potted balls that come back to the table: the colours (also after a foul with the reds on); on a free ball
 * all but the ball on (after a foul the colour on comes back too).
 */
export function getBallsToRespot<B extends Ball>(ballOn: SnookerBallOn, shotData: SnookerShot<B>): BallSet<B> {
    const potted = new BallSet(shotData.getBallsPotted());
    const foul = getPoints(ballOn, shotData) < 0;
    switch (ballOn.kind) {
        case 'red':
        case 'color':
            return foul ? potted.not('red') : new BallSet<B>();
        case 'anyColor':
            return potted.not('red');
        case 'freeBall':
            return potted.not(foul ? 'red' : ballOn.color);
    }
}
