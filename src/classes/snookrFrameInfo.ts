import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';

/** Points a snooker brings at least (the lowest foul) */
const SNOOKER_VALUE = 4;
const MAX_COLOR_VALUE = SnookrRule.getColorValue('black');

/**
 * The most points the players can still score in the frame, with the ball on of the rule.
 */
export function getPointsRemaining(rule: SnookrRule, ballsLeft: SnookrBallSet): number {
    const reds = ballsLeft.only('red').count();
    const colors = ballsLeft.not('red').not('white').reduce((sum, ball) => sum + SnookrRule.getColorValue(ball), 0);
    // every red can be followed by the black
    const points = reds * (1 + MAX_COLOR_VALUE) + colors;

    if (rule instanceof SnookrRuleExpectingAnyColor) {
        // the colour after the potted red
        return points + MAX_COLOR_VALUE;
    }
    if (rule instanceof SnookrRuleFreeBall) {
        // the nominated ball counts as one more ball on
        return points + (rule.getExpectedColor() === 'red' ? 1 + MAX_COLOR_VALUE : SnookrRule.getColorValue(rule.getExpectedColor()));
    }
    return points;
}

/**
 * Snookers the player needs to be able to draw level, 0 when the points left on the table are enough.
 */
export function getSnookersRequired(score: number, opponentScore: number, pointsRemaining: number): number {
    const missing = opponentScore - score - pointsRemaining;
    return missing > 0 ? Math.ceil(missing / SNOOKER_VALUE) : 0;
}

/**
 * The value of the ball on and the points left after it is potted (the lowest when the player chooses the colour).
 */
function getBallOnPot(rule: SnookrRule, pointsRemaining: number): { value: number; pointsLeft: number } | null {
    if (rule instanceof SnookrRuleExpectingRed || (rule instanceof SnookrRuleFreeBall && rule.getExpectedColor() === 'red')) {
        // the colour after the red is the player's chance only
        return { value: 1, pointsLeft: pointsRemaining - 1 - MAX_COLOR_VALUE };
    }
    if (rule instanceof SnookrRuleExpectingAnyColor) {
        return { value: SnookrRule.getColorValue('yellow'), pointsLeft: pointsRemaining - MAX_COLOR_VALUE };
    }
    if (rule instanceof SnookrRuleExpectingColor || rule instanceof SnookrRuleFreeBall) {
        const value = SnookrRule.getColorValue(rule.getExpectedColor());
        return { value, pointsLeft: pointsRemaining - value };
    }
    return null;
}

/**
 * Frame ball: after potting the ball on the opponent needs snookers (and does not need them yet).
 */
export function isFrameBall(rule: SnookrRule, score: number, opponentScore: number, pointsRemaining: number): boolean {
    const pot = getBallOnPot(rule, pointsRemaining);
    if (!pot || getSnookersRequired(opponentScore, score, pointsRemaining) > 0) {
        return false;
    }
    return getSnookersRequired(opponentScore, score + pot.value, pot.pointsLeft) > 0;
}
