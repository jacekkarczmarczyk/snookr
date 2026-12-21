import type { BallColor } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';

/**
 * Formerly SnookrRule::getFreeBallRule - moved out of the base class, because the base class
 * cannot import its own subclasses (circular ES module imports break `class ... extends`).
 */
export function getFreeBallRule(rule: SnookrRule, ballsAfterUnpot: SnookrBallSet, color: BallColor): SnookrRule {
    const nextBallType = ballsAfterUnpot.only('red').count() ? 'red' : color;

    if (SnookrRule.isFreeBall(ballsAfterUnpot, nextBallType)) {
        return new SnookrRuleFreeBall(1 - rule.getPlayer(), nextBallType);
    }

    return nextBallType === 'red' ? new SnookrRuleExpectingRed(1 - rule.getPlayer()) : new SnookrRuleExpectingColor(1 - rule.getPlayer(), nextBallType);
}
