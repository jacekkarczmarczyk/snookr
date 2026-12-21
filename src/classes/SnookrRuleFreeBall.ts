import { getFreeBallRule } from './getFreeBallRule';
import type { BallColor, SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFrameOver } from './SnookrRuleFrameOver';
import type { SnookrShotData } from './SnookrShotData';

export class SnookrRuleFreeBall extends SnookrRule {
    protected readonly ruleName = 'SnookrRuleFreeBall';

    constructor(player: number, private readonly _expectedColor: BallColor) {
        super(player);
    }

    getExpectedColor(): BallColor {
        return this._expectedColor;
    }

    toString(): string {
        return this.ruleName + ': ' + this._expectedColor;
    }

    getFollowingRule(shotData: SnookrShotData, ballsLeft: SnookrBallSet): SnookrRule {
        const points = this.getPoints(shotData);
        return this.getNextRule(points, (new SnookrBallSet).add(ballsLeft).add(this.getBallsToUnpot(shotData)));
    }

    forPlayer(player: number): SnookrRule {
        return new SnookrRuleFreeBall(player, this._expectedColor);
    }

    /**
     * Any ball may be hit first: the nominated ball acts as the ball on.
     */
    isBallOn(ball: SnookrBall): boolean {
        return ball.getBallType() !== 'white';
    }

    getBallOnFoulValue(): number {
        return SnookrRule.getColorFaulValue(this._expectedColor);
    }

    /**
     * The nominated ball (hit first, not of the colour on) when it is not the ball on itself.
     */
    getNominatedBall(shotData: SnookrShotData): SnookrBall | null {
        const firstTouched = shotData.getFirstTouched();
        return firstTouched && firstTouched.getBallType() !== this._expectedColor ? firstTouched : null;
    }

    isFoulPot(ball: SnookrBall, shotData: SnookrShotData): boolean {
        return ball.getBallType() !== this._expectedColor && ball !== shotData.getFirstTouched();
    }

    /**
     * Potted balls come back except the ball on (after a foul the colours on come back too)
     */
    /**
     * Whether the shot leaves the opponent snookered by the nominated ball: a foul, unless only the pink and the black
     * are left.
     *
     * @param ballsLeft unpotted balls after the shot
     * @param nextRule rule of the opponent's shot
     */
    leavesSnookerBehindNominatedBall(shotData: SnookrShotData, ballsLeft: SnookrBallSet, nextRule: SnookrRule): boolean {
        const nominatedBall = this.getNominatedBall(shotData);
        if (!nominatedBall || nominatedBall.isPotted() || this.getPoints(shotData) !== 0) {
            return false;
        }
        if (!ballsLeft.not('white').not('pink').not('black').count()) {
            return false;
        }

        const ballsOn = ballsLeft.filter(ball => ball.getBallType() !== 'white' && nextRule.isBallOn(ball));
        return ballsOn.count() > 0
            && SnookrRule.isSnookered(ballsLeft, ballsOn)
            && !SnookrRule.isSnookered(ballsLeft.not(nominatedBall), ballsOn);
    }

    getBallsToUnpot(shotData: SnookrShotData): SnookrBallSet {
        return shotData.getBallsPotted().not(this.getPoints(shotData) < 0 ? 'red' : this._expectedColor);
    }

    getPointsArray(shotData: SnookrShotData): number[] {
        const expectedColor = this._expectedColor;
        const points = shotData.getFirstTouched() ? [] : [SnookrRule.getColorFaulValue(expectedColor)];

        if (shotData.isFreeBallSnooker()) {
            points.push(SnookrRule.getColorFaulValue(expectedColor));
        }

        shotData.getBallsPotted().forEach(function (pottedBall) {
            if (pottedBall.getBallType() !== expectedColor && pottedBall !== shotData.getFirstTouched()) {
                points.push(SnookrRule.getColorFaulValue(pottedBall));
                points.push(SnookrRule.getColorFaulValue(expectedColor));
            } else if (expectedColor === 'red' || pottedBall === shotData.getFirstTouched()) {
                points.push(SnookrRule.getColorValue(expectedColor));
            }
        });

        return points;
    }

    getNextRule(points: number, ballsAfterUnpot: SnookrBallSet): SnookrRule {
        if (this._expectedColor !== 'red' && points >= 0) {
            return new SnookrRuleExpectingColor(points ? this.getPlayer() : (1 - this.getPlayer()), this._expectedColor);
        } else if (this._expectedColor === 'red' && points === 0) {
            return new SnookrRuleExpectingRed(1 - this.getPlayer());
        } else if (this._expectedColor === 'red' && points > 0) {
            return new SnookrRuleExpectingAnyColor(this.getPlayer());
        } else if (this._expectedColor === 'black') {
            return new SnookrRuleFrameOver(this.getPlayer());
        } else {
            return getFreeBallRule(this, ballsAfterUnpot, 'yellow');
        }
    }
}
