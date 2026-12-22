import { getFreeBallRule } from './getFreeBallRule';
import type { BallColor, Ball } from '../ball';
import { BallSet } from '../BallSet';
import { Rule } from './Rule';
import { RuleFrameOver } from './RuleFrameOver';
import type { Shot } from '../Shot';

export class RuleExpectingColor extends Rule {
    protected readonly ruleName = 'RuleExpectingColor';

    constructor(player: number, private readonly _expectedColor: BallColor) {
        super(player);
    }

    getExpectedColor(): BallColor {
        return this._expectedColor;
    }

    toString(): string {
        return this.ruleName + ': ' + this._expectedColor;
    }

    getFollowingRule(shotData: Shot, ballsLeft: BallSet): Rule {
        const points = this.getPoints(shotData);
        const ballsToUnpot = points < 0 ? shotData.getBallsPotted().not('red') : new BallSet();
        return this.getNextRule(points, (new BallSet).add(ballsLeft).add(ballsToUnpot));
    }

    forPlayer(player: number): Rule {
        return new RuleExpectingColor(player, this._expectedColor);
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
        if (points === 0) {
            return new RuleExpectingColor(1 - this.getPlayer(), this._expectedColor);
        }

        if (this._expectedColor === 'black') {
            return new RuleFrameOver(this.getPlayer());
        }

        if (points > 0) {
            const nextColors: Partial<Record<BallColor, BallColor>> = {
                yellow: 'green',
                green: 'brown',
                brown: 'blue',
                blue: 'pink',
                pink: 'black'
            };
            return new RuleExpectingColor(this.getPlayer(), nextColors[this._expectedColor]!);
        }

        return getFreeBallRule(this, ballsAfterUnpot, this._expectedColor);
    }
}
