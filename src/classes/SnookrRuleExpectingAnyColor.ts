import { getFreeBallRule } from './getFreeBallRule';
import type { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import type { SnookrShotData } from './SnookrShotData';

export class SnookrRuleExpectingAnyColor extends SnookrRule {
    protected readonly ruleName = 'SnookrRuleExpectingAnyColor';

    getFollowingRule(shotData: SnookrShotData, ballsLeft: SnookrBallSet): SnookrRule {
        const points = this.getPoints(shotData);
        const ballsToUnpot = shotData.getBallsPotted().not('red');
        return this.getNextRule(points, (new SnookrBallSet).add(ballsLeft).add(ballsToUnpot));
    }

    forPlayer(player: number): SnookrRule {
        return new SnookrRuleExpectingAnyColor(player);
    }

    isBallOn(ball: SnookrBall): boolean {
        return ball.getBallType() !== 'red' && ball.getBallType() !== 'white';
    }

    /**
     * The colour hit first acts as the nominated ball.
     */
    getBallOnFoulValue(shotData: SnookrShotData): number {
        return this.isBallOnHitFirst(shotData) ? SnookrRule.getColorFaulValue(shotData.getFirstTouched()) : -4;
    }

    isFoulPot(ball: SnookrBall, shotData: SnookrShotData): boolean {
        return ball !== shotData.getFirstTouched();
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
