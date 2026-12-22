import type { BallColor } from '../ball';
import type { Rule } from './Rule';
import { RuleExpectingAnyColor } from './RuleExpectingAnyColor';
import { RuleExpectingColor } from './RuleExpectingColor';
import { RuleExpectingRed } from './RuleExpectingRed';
import { RuleFreeBall } from './RuleFreeBall';

/**
 * The ball on in snooker: a red, the colour in sequence, any colour after a red (nominated), or a free ball - any
 * ball nominated as the given ball on (WPBSA S3 R12).
 */
export type SnookerBallOn =
    | { kind: 'red' }
    | { kind: 'color'; color: BallColor }
    | { kind: 'anyColor' }
    | { kind: 'freeBall'; color: BallColor };

/**
 * The ball on of the rule (there is none after the frame is over).
 */
export function ballOnOf(rule: Rule): SnookerBallOn {
    if (rule instanceof RuleExpectingRed) {
        return { kind: 'red' };
    }
    if (rule instanceof RuleExpectingAnyColor) {
        return { kind: 'anyColor' };
    }
    if (rule instanceof RuleExpectingColor) {
        return { kind: 'color', color: rule.getExpectedColor() };
    }
    if (rule instanceof RuleFreeBall) {
        return { kind: 'freeBall', color: rule.getExpectedColor() };
    }
    throw new Error(`No ball on: ${rule.toString()}`);
}
