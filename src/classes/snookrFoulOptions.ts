import type { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import type { SnookrShotData } from './SnookrShotData';

/** After this many misses in a row the balls are no longer put back */
export const MAX_MISSES = 3;

export type FoulOptionKind =
    /** the other player plays from the position left */
    | 'incoming'
    /** the offender plays again from the position left */
    | 'offenderAgain'
    /** miss: the balls are put back where they were before the shot and the offender plays again */
    | 'restore';

export interface FoulOption {
    kind: FoulOptionKind;
    /** Rule of the next shot */
    rule: SnookrRule;
    /** Whether the player has the cue ball in hand */
    settingCueBall: boolean;
}

/**
 * The ball on of the rule without the free ball: the free ball is only for the player who was fouled (WPBSA
 * Section 3 Rule 12(f)).
 */
export function withoutFreeBall(rule: SnookrRule): SnookrRule {
    if (!(rule instanceof SnookrRuleFreeBall)) {
        return rule;
    }
    const color = rule.getExpectedColor();
    return color === 'red' ? new SnookrRuleExpectingRed(rule.getPlayer()) : new SnookrRuleExpectingColor(rule.getPlayer(), color);
}

/**
 * What the other player may choose after a foul.
 *
 * @param rule the rule of the shot with the foul
 * @param nextRule the rule of the next shot played from the position left (by the other player)
 * @param settingCueBall whether the cue ball went in (ball in hand from the position left)
 * @param missCount misses in a row after which the balls were already put back
 * @param penaltyPointsRequired a player needed penalty points (snookers) before or after the shot: no miss
 */
export function getFoulOptions(rule: SnookrRule, shotData: SnookrShotData, nextRule: SnookrRule, settingCueBall: boolean, missCount: number, penaltyPointsRequired = false): FoulOption[] {
    const options: FoulOption[] = [
        { kind: 'incoming', rule: nextRule, settingCueBall },
        { kind: 'offenderAgain', rule: withoutFreeBall(nextRule).forPlayer(rule.getPlayer()), settingCueBall },
    ];

    if (!rule.isBallOnHitFirst(shotData) && missCount < MAX_MISSES && !penaltyPointsRequired) {
        options.push({ kind: 'restore', rule, settingCueBall: false });
    }

    return options;
}
