import type { SnookrBall } from './SnookrBall';
import type { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import type { SnookrShotData } from './SnookrShotData';

const BALL_NAMES: Record<string, string> = {
    white: 'biała',
    red: 'czerwona',
    yellow: 'żółta',
    green: 'zielona',
    brown: 'brązowa',
    blue: 'niebieska',
    pink: 'różowa',
    black: 'czarna',
};

/** The foul when the shot clock runs out (WEPF 6j, WPA 3.14, Snooker Shootout R16) */
export const TIME_FOUL = 'Czas na uderzenie minął';

export function ballName(ball: SnookrBall): string {
    return BALL_NAMES[ball.getBallType()] ?? ball.getBallType();
}

/**
 * The ball on of the rule, e.g. "czerwona", "kolor", "free ball (żółta)".
 */
export function describeBallOn(rule: SnookrRule): string {
    if (rule instanceof SnookrRuleExpectingRed) {
        return BALL_NAMES.red;
    }
    if (rule instanceof SnookrRuleExpectingAnyColor) {
        return 'kolor';
    }
    if (rule instanceof SnookrRuleExpectingColor) {
        return BALL_NAMES[rule.getExpectedColor()];
    }
    if (rule instanceof SnookrRuleFreeBall) {
        return `free ball (${BALL_NAMES[rule.getExpectedColor()]})`;
    }
    return rule.toString();
}

/**
 * What the foul was, e.g. "Biała nie trafiła żadnej bili, biała wpadła do łuzy".
 */
export function describeFoul(rule: SnookrRule, shotData: SnookrShotData): string {
    const parts: string[] = [];
    const firstTouched = shotData.getFirstTouched();

    if (!firstTouched) {
        parts.push('biała nie trafiła żadnej bili');
    } else if (!rule.isBallOnHitFirst(shotData)) {
        parts.push(`najpierw trafiona: ${ballName(firstTouched)}, grana: ${describeBallOn(rule)}`);
    }

    const pushedBall = shotData.getPushedBall();
    if (pushedBall) {
        parts.push(`biała poruszyła styczną bilę (${ballName(pushedBall)})`);
    }

    if (shotData.isFreeBallSnooker() && firstTouched) {
        parts.push(rule instanceof SnookrRuleFreeBall
            ? `free ball (${ballName(firstTouched)}) zasnookerował przeciwnika`
            : `zgłoszona bila (${ballName(firstTouched)}) zasnookerowała przeciwnika`);
    }

    const potted = shotData.getBallsPotted();
    if (potted.first('white')) {
        parts.push('biała wpadła do łuzy');
    }

    const wrongPots: string[] = [];
    potted.not('white').forEach(ball => {
        if (rule.isFoulPot(ball, shotData)) {
            wrongPots.push(ballName(ball));
        }
    });
    if (wrongPots.length) {
        parts.push(`wbita niewłaściwa bila: ${wrongPots.join(', ')}`);
    }

    const text = parts.join(', ') || 'faul';
    return text.charAt(0).toUpperCase() + text.slice(1);
}
