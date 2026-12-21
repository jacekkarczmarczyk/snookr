import { getFreeBallRule } from './getFreeBallRule';
import type { BallColor } from './SnookrBall';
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

    getNextRules(shotData: SnookrShotData, ballsLeft: SnookrBallSet): SnookrRule[] {
        const points = this.getPoints(shotData);
        const ballsToUnpot = shotData.getBallsPotted().not(this._expectedColor);
        const nextRule = this.getNextRule(points, (new SnookrBallSet).add(ballsLeft).add(ballsToUnpot));
        const canRepeat = nextRule instanceof SnookrRuleFreeBall || shotData.getBallsPotted().first('white') || !shotData.getFirstTouched();

        const nextRules = [nextRule];
        if (canRepeat) {
            nextRules.push(new SnookrRuleExpectingAnyColor(this.getPlayer()), new SnookrRuleExpectingAnyColor(this.getPlayer()));
        }
        return nextRules;
    }

    getBallsToUnpot(shotData: SnookrShotData): SnookrBallSet {
        return shotData.getBallsPotted().not(this._expectedColor);
    }

    getPointsArray(shotData: SnookrShotData): number[] {
        const expectedColor = this._expectedColor;
        const points = shotData.getFirstTouched() ? [] : [SnookrRule.getColorFaulValue(expectedColor)];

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
