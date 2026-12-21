import { SnookrBall } from './SnookrBall';
import type { BallColor, BallType } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import type { SnookrShotData } from './SnookrShotData';

export abstract class SnookrRule {
    /**
     * Explicit name - constructor.name is mangled by the minifier in the production build
     */
    protected abstract readonly ruleName: string;

    constructor(private readonly _player: number) {
    }

    getPlayer(): number {
        return this._player;
    }

    /**
     * Rule of the next shot when the next player plays from the position left (after a foul the controller offers
     * the alternatives: the offender plays again, or the position is restored after a miss).
     */
    abstract getFollowingRule(shotData: SnookrShotData, ballsLeft: SnookrBallSet): SnookrRule;

    /**
     * The same ball on, played by the given player.
     */
    abstract forPlayer(player: number): SnookrRule;

    /**
     * Whether the cue ball hit a ball on first; false means a miss.
     */
    abstract isBallOnHitFirst(shotData: SnookrShotData): boolean;

    /**
     * Whether potting this ball in this shot is a foul.
     */
    abstract isFoulPot(ball: SnookrBall, shotData: SnookrShotData): boolean;

    abstract getBallsToUnpot(shotData: SnookrShotData): SnookrBallSet;

    getPoints(shotData: SnookrShotData): number {
        const pointsArray = this.getPointsArray(shotData);
        return Math.min(0, ...pointsArray.filter(x => x < 0)) || pointsArray.reduce((carry, item) => carry + item, 0);
    }

    abstract getPointsArray(shotData: SnookrShotData): number[];

    toString(): string {
        return this.ruleName;
    }

    static getColorValues(): Record<BallColor, number> {
        return {
            red: 1,
            yellow: 2,
            green: 3,
            brown: 4,
            blue: 5,
            pink: 6,
            black: 7
        };
    }

    static getColorValue(ball: SnookrBall | BallType): number {
        const ballType = ball instanceof SnookrBall ? ball.getBallType() : ball;
        const colorValue = SnookrRule.getColorValues()[ballType as BallColor];

        if (colorValue !== void 0) {
            return colorValue;
        }

        throw new Error('Invalid ball type');
    }

    static getColorFaulValue(ball: SnookrBall | BallType | null): number {
        const ballType = ball instanceof SnookrBall ? ball.getBallType() : ball;
        if (ballType === 'white') {
            return -4;
        }

        return Math.min(-4, -SnookrRule.getColorValue(ballType!));
    }

    static isFreeBall(unpottedBalls: SnookrBallSet, expectedColor: BallColor): boolean {
        const cueBall = unpottedBalls.only('white').first()!;
        return unpottedBalls.only(expectedColor).reduce<boolean>(function (isFreeBall, objectBall) {
            if (!isFreeBall) {
                return false;
            }

            const hidingBalls = unpottedBalls.not(cueBall).not(objectBall).not(objectBall.getBallType());
            const fullyTouchable = hidingBalls.reduce<boolean>(function (fullyTouchable, hidingBall) {
                return fullyTouchable && !objectBall.isPartiallyHiddenBehind(cueBall, hidingBall);
            }, true);

            return isFreeBall && !fullyTouchable;
        }, true);
    }

    static isSnooker(unpottedBalls: SnookrBallSet, playableBalls: SnookrBallSet): boolean {
        const cueBall = unpottedBalls.only('white').first()!;
        return playableBalls.reduce<boolean>(function (isSnooker, objectBall) {
            if (!isSnooker) {
                return false;
            }

            const hidingBalls = unpottedBalls.not(cueBall).not(objectBall);
            const partiallyTouchable = hidingBalls.reduce<boolean>(function (touchable, hidingBall) {
                return touchable && !objectBall.isHiddenBehind(cueBall, hidingBall);
            }, true);

            return isSnooker && !partiallyTouchable;
        }, true);
    }
}
