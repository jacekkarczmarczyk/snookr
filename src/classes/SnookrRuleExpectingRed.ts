import { getFreeBallRule } from './getFreeBallRule';
import type { BallColor, SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import type { SnookrShotData } from './SnookrShotData';

export class SnookrRuleExpectingRed extends SnookrRule {
    protected readonly ruleName = 'SnookrRuleExpectingRed';
    private readonly _expectedColor: BallColor = 'red';

    getFollowingRule(shotData: SnookrShotData, ballsLeft: SnookrBallSet): SnookrRule {
        const points = this.getPoints(shotData);
        const ballsToUnpot = points < 0 ? shotData.getBallsPotted().not('red') : new SnookrBallSet();
        return this.getNextRule(points, (new SnookrBallSet).add(ballsLeft).add(ballsToUnpot));
    }

    forPlayer(player: number): SnookrRule {
        return new SnookrRuleExpectingRed(player);
    }

    isBallOn(ball: SnookrBall): boolean {
        return ball.getBallType() === this._expectedColor;
    }

    getBallOnFoulValue(): number {
        return SnookrRule.getColorFaulValue(this._expectedColor);
    }

    isFoulPot(ball: SnookrBall): boolean {
        return ball.getBallType() !== this._expectedColor;
    }

    getBallsToUnpot(shotData: SnookrShotData): SnookrBallSet {
        const points = this.getPoints(shotData);
        return points < 0 ? shotData.getBallsPotted().not('red') : new SnookrBallSet();
    }

    getPointsArray(shotData: SnookrShotData): number[] {
        const expectedColor = this._expectedColor;
        const points: number[] = [];
        const firstTouched = shotData.getFirstTouched();

        if (!firstTouched) {
            points.push(SnookrRule.getColorFaulValue(expectedColor));
        } else {
            if (firstTouched.getBallType() !== expectedColor) {
                points.push(SnookrRule.getColorFaulValue(expectedColor));
                points.push(SnookrRule.getColorFaulValue(firstTouched));
            }
        }

        shotData.getBallsPotted().forEach(function (pottedBall) {
            if (pottedBall.getBallType() === expectedColor) {
                points.push(SnookrRule.getColorValue(pottedBall));
            } else {
                points.push(SnookrRule.getColorFaulValue(expectedColor));
                points.push(SnookrRule.getColorFaulValue(pottedBall));
            }
        });

        return points;
    }

    getNextRule(points: number, ballsAfterUnpot: SnookrBallSet): SnookrRule {
        if (this._expectedColor !== 'red' && points >= 0) {
            return new SnookrRuleExpectingColor(this.getPlayer(), this._expectedColor);
        } else if (this._expectedColor === 'red' && points === 0) {
            return new SnookrRuleExpectingRed(1 - this.getPlayer());
        } else if (this._expectedColor === 'red' && points > 0) {
            return new SnookrRuleExpectingAnyColor(this.getPlayer());
        } else {
            return getFreeBallRule(this, ballsAfterUnpot, 'yellow');
        }
    }
}
