import type { BallColor } from '../ball';
import type { BallSet } from '../BallSet';
import { Rule } from './Rule';
import { RuleExpectingColor } from './RuleExpectingColor';
import { RuleExpectingRed } from './RuleExpectingRed';
import { RuleFreeBall } from './RuleFreeBall';

/**
 * Formerly Rule::getFreeBallRule - moved out of the base class, because the base class cannot import its own
 * subclasses (circular ES module imports break `class ... extends`).
 */
export function getFreeBallRule(rule: Rule, ballsAfterUnpot: BallSet, color: BallColor): Rule {
    const nextBallType = ballsAfterUnpot.only('red').count() ? 'red' : color;

    if (Rule.isFreeBall(ballsAfterUnpot, nextBallType)) {
        return new RuleFreeBall(1 - rule.getPlayer(), nextBallType);
    }

    return nextBallType === 'red' ? new RuleExpectingRed(1 - rule.getPlayer()) : new RuleExpectingColor(1 - rule.getPlayer(), nextBallType);
}
