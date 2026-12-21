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
     * Whether the ball may be hit first.
     */
    abstract isBallOn(ball: SnookrBall): boolean;

    /**
     * Whether the cue ball hit a ball on first; false means a miss.
     */
    isBallOnHitFirst(shotData: SnookrShotData): boolean {
        const firstTouched = shotData.getFirstTouched();
        return !!firstTouched && this.isBallOn(firstTouched);
    }

    /**
     * Whether potting this ball in this shot is a foul.
     */
    abstract isFoulPot(ball: SnookrBall, shotData: SnookrShotData): boolean;

    abstract getBallsToUnpot(shotData: SnookrShotData): SnookrBallSet;

    getPoints(shotData: SnookrShotData): number {
        const pointsArray = [...this.getPointsArray(shotData), ...this.getPushStrokePoints(shotData)];
        return Math.min(0, ...pointsArray.filter(x => x < 0)) || pointsArray.reduce((carry, item) => carry + item, 0);
    }

    abstract getPointsArray(shotData: SnookrShotData): number[];

    /**
     * Penalty of a foul on the ball on (negative), e.g. when the cue ball hits nothing.
     */
    abstract getBallOnFoulValue(shotData: SnookrShotData): number;

    /**
     * Moving the ball touching the cue ball: the value of the ball on or of the touching ball, whichever is higher.
     */
    private getPushStrokePoints(shotData: SnookrShotData): number[] {
        const pushedBall = shotData.getPushedBall();
        return pushedBall ? [this.getBallOnFoulValue(shotData), SnookrRule.getColorFaulValue(pushedBall)] : [];
    }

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
        return SnookrRule.isSnookered(unpottedBalls, unpottedBalls.only(expectedColor));
    }

    /**
     * Snookered: no ball on can be hit full on both its edges in a straight line, because a ball not on is in the
     * way.
     *
     * @param ballsOn the unpotted balls on
     */
    static isSnookered(unpottedBalls: SnookrBallSet, ballsOn: SnookrBallSet): boolean {
        const cueBall = unpottedBalls.only('white').first();
        if (!cueBall) {
            return false;
        }
        const hidingBalls = unpottedBalls.not(cueBall).filter(ball => !ballsOn.only(ball).count());
        return ballsOn.reduce<boolean>(
            (snookered, objectBall) => snookered && hidingBalls.reduce<boolean>((hidden, hidingBall) => hidden || objectBall.isPartiallyHiddenBehind(cueBall, hidingBall), false),
            true,
        );
    }
}
