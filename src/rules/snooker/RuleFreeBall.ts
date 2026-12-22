import { getFreeBallRule } from './getFreeBallRule';
import type { BallColor, Ball } from '../ball';
import { BallSet } from '../BallSet';
import { Rule } from './Rule';
import { RuleExpectingAnyColor } from './RuleExpectingAnyColor';
import { RuleExpectingColor } from './RuleExpectingColor';
import { RuleExpectingRed } from './RuleExpectingRed';
import { RuleFrameOver } from './RuleFrameOver';
import type { Shot } from '../Shot';

export class RuleFreeBall extends Rule {
    protected readonly ruleName = 'RuleFreeBall';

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
        const ballsAfterUnpot = (new BallSet).add(ballsLeft).add(this.getBallsToUnpot(shotData));
        if (this._expectedColor !== 'red' && points > 0 && this.isBallOnPotted(shotData)) {
            // WPBSA S3 R12(d), (e): the colour on stays off the table, the next colour is on
            return new RuleExpectingColor(this.getPlayer(), this._expectedColor).getNextRule(points, ballsAfterUnpot);
        }
        return this.getNextRule(points, ballsAfterUnpot);
    }

    private isBallOnPotted(shotData: Shot): boolean {
        return shotData.getBallsPotted().only(this._expectedColor).count() > 0;
    }

    forPlayer(player: number): Rule {
        return new RuleFreeBall(player, this._expectedColor);
    }

    /**
     * Any ball may be hit first: the nominated ball acts as the ball on.
     */
    isBallOn(ball: Ball): boolean {
        return ball.getBallType() !== 'white';
    }

    getBallOnFoulValue(): number {
        return Rule.getColorFaulValue(this._expectedColor);
    }

    /**
     * The nominated free ball (WPBSA S3 R12(a)) when it is not the ball on itself: the called ball, without a call
     * the ball hit first.
     */
    getNominatedBall(shotData: Shot): Ball | null {
        const nominated = shotData.getCall()?.ball ?? shotData.getFirstTouched();
        return nominated && nominated.getBallType() !== this._expectedColor ? nominated : null;
    }

    /**
     * With a nomination the cue ball must hit first the nominated ball or a ball on (WPBSA S3 R12(b)(i)).
     */
    isBallOnHitFirst(shotData: Shot): boolean {
        const first = shotData.getFirstTouched();
        const called = shotData.getCall()?.ball;
        return !!first && (!called || first === called || first.getBallType() === this._expectedColor);
    }

    isFoulPot(ball: Ball, shotData: Shot): boolean {
        return ball.getBallType() !== this._expectedColor && ball !== this.getNominatedBall(shotData);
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
    leavesSnookerBehindNominatedBall(shotData: Shot, ballsLeft: BallSet, nextRule: Rule): boolean {
        const nominatedBall = this.getNominatedBall(shotData);
        if (!nominatedBall || nominatedBall.isPotted() || this.getPoints(shotData) !== 0) {
            return false;
        }
        if (!ballsLeft.not('white').not('pink').not('black').count()) {
            return false;
        }

        const ballsOn = ballsLeft.filter(ball => ball.getBallType() !== 'white' && nextRule.isBallOn(ball));
        return ballsOn.count() > 0
            && Rule.isSnookered(ballsLeft, ballsOn)
            && !Rule.isSnookered(ballsLeft.not(nominatedBall), ballsOn);
    }

    getBallsToUnpot(shotData: Shot): BallSet {
        return shotData.getBallsPotted().not(this.getPoints(shotData) < 0 ? 'red' : this._expectedColor);
    }

    getPointsArray(shotData: Shot): number[] {
        const expectedColor = this._expectedColor;
        const first = shotData.getFirstTouched();
        const nominated = this.getNominatedBall(shotData) ?? first;
        const points = first ? [] : [Rule.getColorFaulValue(expectedColor)];

        if (first && !this.isBallOnHitFirst(shotData)) {
            // WPBSA S3 R11(b)(iv): the value of the ball on or of the ball hit, whichever is higher
            points.push(Rule.getColorFaulValue(first), Rule.getColorFaulValue(expectedColor));
        }

        if (shotData.isFreeBallSnooker()) {
            points.push(Rule.getColorFaulValue(expectedColor));
        }

        // WPBSA S3 R12(c), (d), (e): the ball on potted is scored, also after the free ball was hit first; the free ball
        // potted is scored as the ball on, but not together with a colour on (with Reds on each ball counts)
        const ballOnPotted = this.isBallOnPotted(shotData);
        shotData.getBallsPotted().forEach(function (pottedBall) {
            if (pottedBall.getBallType() === expectedColor) {
                points.push(Rule.getColorValue(expectedColor));
            } else if (pottedBall !== nominated) {
                points.push(Rule.getColorFaulValue(pottedBall));
                points.push(Rule.getColorFaulValue(expectedColor));
            } else if (expectedColor === 'red' || !ballOnPotted) {
                points.push(Rule.getColorValue(expectedColor));
            }
        });

        return points;
    }

    getNextRule(points: number, ballsAfterUnpot: BallSet): Rule {
        if (this._expectedColor !== 'red' && points >= 0) {
            return new RuleExpectingColor(points ? this.getPlayer() : (1 - this.getPlayer()), this._expectedColor);
        } else if (this._expectedColor === 'red' && points === 0) {
            return new RuleExpectingRed(1 - this.getPlayer());
        } else if (this._expectedColor === 'red' && points > 0) {
            return new RuleExpectingAnyColor(this.getPlayer());
        } else if (this._expectedColor === 'black') {
            return new RuleFrameOver(this.getPlayer());
        } else {
            return getFreeBallRule(this, ballsAfterUnpot, 'yellow');
        }
    }
}
