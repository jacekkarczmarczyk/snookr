import type { Ball } from './ball';
import type { Shot } from './Shot';
import type { Rule } from './snooker/Rule';
import { RuleExpectingAnyColor } from './snooker/RuleExpectingAnyColor';
import { RuleExpectingColor } from './snooker/RuleExpectingColor';
import { RuleExpectingRed } from './snooker/RuleExpectingRed';
import { RuleFreeBall } from './snooker/RuleFreeBall';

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

export function ballName(ball: Ball): string {
    return BALL_NAMES[ball.getBallType()] ?? ball.getBallType();
}

/**
 * The ball on of the rule, e.g. "czerwona", "kolor", "free ball (żółta)".
 */
export function describeBallOn(rule: Rule): string {
    if (rule instanceof RuleExpectingRed) {
        return BALL_NAMES.red;
    }
    if (rule instanceof RuleExpectingAnyColor) {
        return 'kolor';
    }
    if (rule instanceof RuleExpectingColor) {
        return BALL_NAMES[rule.getExpectedColor()];
    }
    if (rule instanceof RuleFreeBall) {
        return `free ball (${BALL_NAMES[rule.getExpectedColor()]})`;
    }
    return rule.toString();
}

/**
 * What the foul was, e.g. "Biała nie trafiła żadnej bili, biała wpadła do łuzy".
 */
export function describeFoul(rule: Rule, shotData: Shot): string {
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
        parts.push(rule instanceof RuleFreeBall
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
