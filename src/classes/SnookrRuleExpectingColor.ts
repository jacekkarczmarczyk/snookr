import { getFreeBallRule } from './getFreeBallRule';
import type { BallColor, SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleFrameOver } from './SnookrRuleFrameOver';
import type { SnookrShotData } from './SnookrShotData';

export class SnookrRuleExpectingColor extends SnookrRule {
    protected readonly ruleName = 'SnookrRuleExpectingColor';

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
        const ballsToUnpot = points < 0 ? shotData.getBallsPotted().not('red') : new SnookrBallSet();
        return this.getNextRule(points, (new SnookrBallSet).add(ballsLeft).add(ballsToUnpot));
    }

    forPlayer(player: number): SnookrRule {
        return new SnookrRuleExpectingColor(player, this._expectedColor);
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
        if (points === 0) {
            return new SnookrRuleExpectingColor(1 - this.getPlayer(), this._expectedColor);
        }

        if (this._expectedColor === 'black') {
            return new SnookrRuleFrameOver(this.getPlayer());
        }

        if (points > 0) {
            const nextColors: Partial<Record<BallColor, BallColor>> = {
                yellow: 'green',
                green: 'brown',
                brown: 'blue',
                blue: 'pink',
                pink: 'black'
            };
            return new SnookrRuleExpectingColor(this.getPlayer(), nextColors[this._expectedColor]!);
        }

        return getFreeBallRule(this, ballsAfterUnpot, this._expectedColor);
    }
}
