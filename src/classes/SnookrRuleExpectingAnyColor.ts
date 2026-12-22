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
     * The nominated colour (WPBSA S2 R12); without a nomination the ball hit first acts as the nominated ball.
     */
    getNominated(shotData: SnookrShotData): SnookrBall | null {
        const called = shotData.getCall()?.ball;
        return called && this.isBallOn(called) ? called : shotData.getFirstTouched();
    }

    /**
     * The cue ball hit the nominated colour first (WPBSA S2 R21(a)).
     */
    isBallOnHitFirst(shotData: SnookrShotData): boolean {
        const first = shotData.getFirstTouched();
        return !!first && this.isBallOn(first) && first === this.getNominated(shotData);
    }

    /**
     * The value of the nominated colour; 4 when no colour was nominated nor hit first.
     */
    getBallOnFoulValue(shotData: SnookrShotData): number {
        const nominated = this.getNominated(shotData);
        return nominated && this.isBallOn(nominated) ? SnookrRule.getColorFaulValue(nominated) : -4;
    }

    /**
     * Six Reds Snooker (WPBSA S3 R19(d), R11(a)(ix)): after a non-scoring stroke on the nominated colour the opponent
     * must not be left snookered by it on all the balls on.
     *
     * @param ballsLeft unpotted balls after the shot
     * @param nextRule rule of the opponent's shot
     */
    leavesSnookerBehindNominatedBall(shotData: SnookrShotData, ballsLeft: SnookrBallSet, nextRule: SnookrRule): boolean {
        const nominated = this.getNominated(shotData);
        if (!nominated || !this.isBallOn(nominated) || nominated.isPotted() || this.getPoints(shotData) !== 0) {
            return false;
        }

        const ballsOn = ballsLeft.filter(ball => ball.getBallType() !== 'white' && nextRule.isBallOn(ball));
        return ballsOn.count() > 0
            && SnookrRule.isSnookered(ballsLeft, ballsOn)
            && !SnookrRule.isSnookered(ballsLeft.not(nominated), ballsOn);
    }

    isFoulPot(ball: SnookrBall, shotData: SnookrShotData): boolean {
        return ball !== this.getNominated(shotData);
    }

    getBallsToUnpot(shotData: SnookrShotData): SnookrBallSet {
        return shotData.getBallsPotted().not('red');
    }

    /**
     * WPBSA S3 R11: the cue ball hits first a ball other than the nominated colour - the value of the nominated
     * colour or of the ball hit, whichever is higher (b)(iv); no ball hit - the value of the ball on (a)(vi); a ball
     * other than the nominated one potted - the higher of the two (b)(iii).
     */
    getPointsArray(shotData: SnookrShotData): number[] {
        const points: number[] = [];
        const first = shotData.getFirstTouched();
        const nominated = this.getNominated(shotData);
        const nominatedFoulValue = nominated && this.isBallOn(nominated) ? SnookrRule.getColorFaulValue(nominated) : -4;

        if (!first) {
            points.push(nominatedFoulValue);
        } else if (!this.isBallOnHitFirst(shotData)) {
            points.push(SnookrRule.getColorFaulValue(first), nominatedFoulValue);
        }

        // WPBSA S3 R11(a)(ix): the value of the ball on
        if (shotData.isFreeBallSnooker()) {
            points.push(nominatedFoulValue);
        }

        shotData.getBallsPotted().forEach(function (pottedBall) {
            if (pottedBall === nominated) {
                points.push(SnookrRule.getColorValue(pottedBall));
            } else {
                points.push(nominatedFoulValue);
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
