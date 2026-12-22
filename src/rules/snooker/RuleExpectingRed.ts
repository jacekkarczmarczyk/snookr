import { getFreeBallRule } from './getFreeBallRule';
import type { BallColor, Ball } from '../ball';
import { BallSet } from '../BallSet';
import { Rule } from './Rule';
import { RuleExpectingAnyColor } from './RuleExpectingAnyColor';
import { RuleExpectingColor } from './RuleExpectingColor';
import type { Shot } from '../Shot';

export class RuleExpectingRed extends Rule {
    protected readonly ruleName = 'RuleExpectingRed';
    private readonly _expectedColor: BallColor = 'red';

    getFollowingRule(shotData: Shot, ballsLeft: BallSet): Rule {
        const points = this.getPoints(shotData);
        const ballsToUnpot = points < 0 ? shotData.getBallsPotted().not('red') : new BallSet();
        return this.getNextRule(points, (new BallSet).add(ballsLeft).add(ballsToUnpot));
    }

    forPlayer(player: number): Rule {
        return new RuleExpectingRed(player);
    }

    isBallOn(ball: Ball): boolean {
        return ball.getBallType() === this._expectedColor;
    }

    getBallOnFoulValue(): number {
        return Rule.getColorFaulValue(this._expectedColor);
    }

    isFoulPot(ball: Ball): boolean {
        return ball.getBallType() !== this._expectedColor;
    }

    getBallsToUnpot(shotData: Shot): BallSet {
        const points = this.getPoints(shotData);
        return points < 0 ? shotData.getBallsPotted().not('red') : new BallSet();
    }

    getPointsArray(shotData: Shot): number[] {
        const expectedColor = this._expectedColor;
        const points: number[] = [];
        const firstTouched = shotData.getFirstTouched();

        if (!firstTouched) {
            points.push(Rule.getColorFaulValue(expectedColor));
        } else {
            if (firstTouched.getBallType() !== expectedColor) {
                points.push(Rule.getColorFaulValue(expectedColor));
                points.push(Rule.getColorFaulValue(firstTouched));
            }
        }

        shotData.getBallsPotted().forEach(function (pottedBall) {
            if (pottedBall.getBallType() === expectedColor) {
                points.push(Rule.getColorValue(pottedBall));
            } else {
                points.push(Rule.getColorFaulValue(expectedColor));
                points.push(Rule.getColorFaulValue(pottedBall));
            }
        });

        return points;
    }

    getNextRule(points: number, ballsAfterUnpot: BallSet): Rule {
        if (this._expectedColor !== 'red' && points >= 0) {
            return new RuleExpectingColor(this.getPlayer(), this._expectedColor);
        } else if (this._expectedColor === 'red' && points === 0) {
            return new RuleExpectingRed(1 - this.getPlayer());
        } else if (this._expectedColor === 'red' && points > 0) {
            return new RuleExpectingAnyColor(this.getPlayer());
        } else {
            return getFreeBallRule(this, ballsAfterUnpot, 'yellow');
        }
    }
}
