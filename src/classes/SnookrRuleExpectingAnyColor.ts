import { getFreeBallRule } from './getFreeBallRule';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import type { SnookrShotData } from './SnookrShotData';

export class SnookrRuleExpectingAnyColor extends SnookrRule {
    protected readonly ruleName = 'SnookrRuleExpectingAnyColor';

    getNextRules(shotData: SnookrShotData, ballsLeft: SnookrBallSet): SnookrRule[] {
        const points = this.getPoints(shotData);
        const ballsToUnpot = shotData.getBallsPotted().not('red');
        const nextRule = this.getNextRule(points, (new SnookrBallSet).add(ballsLeft).add(ballsToUnpot));
        const canRepeat = nextRule instanceof SnookrRuleFreeBall || shotData.getBallsPotted().first('white') || !shotData.getFirstTouched() || shotData.getFirstTouched()!.getBallType() === 'red';

        const nextRules = [nextRule];
        if (canRepeat) {
            nextRules.push(new SnookrRuleExpectingAnyColor(this.getPlayer()), new SnookrRuleExpectingAnyColor(this.getPlayer()));
        }
        return nextRules;
    }

    getBallsToUnpot(shotData: SnookrShotData): SnookrBallSet {
        return shotData.getBallsPotted().not('red');
    }

    getPointsArray(shotData: SnookrShotData): number[] {
        const points: number[] = [];

        if (!shotData.getFirstTouched() || shotData.getFirstTouched()!.getBallType() === 'red') {
            points.push(-4);
        }

        shotData.getBallsPotted().forEach(function (pottedBall) {
            if (pottedBall === shotData.getFirstTouched()) {
                points.push(SnookrRule.getColorValue(pottedBall));
            } else {
                points.push(SnookrRule.getColorFaulValue(shotData.getFirstTouched()));
                points.push(SnookrRule.getColorFaulValue(pottedBall));
            }
        });

        return points;
    }

    getNextRule(points: number, ballsAfterUnpot: SnookrBallSet): SnookrRule {
        if (points < 0) {
            return getFreeBallRule(this, ballsAfterUnpot, 'yellow');
        } else if (ballsAfterUnpot.only('red').count()) {
            return new SnookrRuleExpectingRed(points ? this.getPlayer() : (1 - this.getPlayer()));
        } else {
            return new SnookrRuleExpectingColor(points ? this.getPlayer() : (1 - this.getPlayer()), 'yellow');
        }
    }
}
