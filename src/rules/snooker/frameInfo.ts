import type { BallSet } from '../BallSet';
import { Rule } from './Rule';
import { RuleExpectingAnyColor } from './RuleExpectingAnyColor';
import { RuleExpectingColor } from './RuleExpectingColor';
import { RuleExpectingRed } from './RuleExpectingRed';
import { RuleFreeBall } from './RuleFreeBall';

/** Points a snooker brings at least (the lowest foul) */
const SNOOKER_VALUE = 4;
const MAX_COLOR_VALUE = Rule.getColorValue('black');

/**
 * The most points the players can still score in the frame, with the ball on of the rule.
 */
export function getPointsRemaining(rule: Rule, ballsLeft: BallSet): number {
    const reds = ballsLeft.only('red').count();
    const colors = ballsLeft.not('red').not('white').reduce((sum, ball) => sum + Rule.getColorValue(ball), 0);
    // every red can be followed by the black
    const points = reds * (1 + MAX_COLOR_VALUE) + colors;

    if (rule instanceof RuleExpectingAnyColor) {
        // the colour after the potted red
        return points + MAX_COLOR_VALUE;
    }
    if (rule instanceof RuleFreeBall) {
        // the nominated ball counts as one more ball on
        return points + (rule.getExpectedColor() === 'red' ? 1 + MAX_COLOR_VALUE : Rule.getColorValue(rule.getExpectedColor()));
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
function getBallOnPot(rule: Rule, pointsRemaining: number): { value: number; pointsLeft: number } | null {
    if (rule instanceof RuleExpectingRed || (rule instanceof RuleFreeBall && rule.getExpectedColor() === 'red')) {
        // the colour after the red is the player's chance only
        return { value: 1, pointsLeft: pointsRemaining - 1 - MAX_COLOR_VALUE };
    }
    if (rule instanceof RuleExpectingAnyColor) {
        return { value: Rule.getColorValue('yellow'), pointsLeft: pointsRemaining - MAX_COLOR_VALUE };
    }
    if (rule instanceof RuleExpectingColor || rule instanceof RuleFreeBall) {
        const value = Rule.getColorValue(rule.getExpectedColor());
        return { value, pointsLeft: pointsRemaining - value };
    }
    return null;
}

/**
 * Frame ball: after potting the ball on the opponent needs snookers (and does not need them yet).
 */
export function isFrameBall(rule: Rule, score: number, opponentScore: number, pointsRemaining: number): boolean {
    const pot = getBallOnPot(rule, pointsRemaining);
    if (!pot || getSnookersRequired(opponentScore, score, pointsRemaining) > 0) {
        return false;
    }
    return getSnookersRequired(opponentScore, score + pot.value, pot.pointsLeft) > 0;
}
