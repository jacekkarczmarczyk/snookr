import { SNOOKER_SHOOTOUT, SNOOKER_SIX_REDS, SnookerRuleset } from '../rules';
import type { FrameState, Ruleset } from '../rules';
import type { SnookrBall } from './SnookrBall';

/**
 * The rules of the snooker games by the name in the game file (rules); the pool games are in snookrPoolGames.ts.
 */
const SNOOKER_RULES: Record<string, () => Ruleset<FrameState, SnookrBall>> = {
    snooker: () => new SnookerRuleset(),
    shootout: () => new SnookerRuleset(SNOOKER_SHOOTOUT),
    sixreds: () => new SnookerRuleset(SNOOKER_SIX_REDS),
};

export function createSnookerRuleset(name = 'snooker'): Ruleset<FrameState, SnookrBall> {
    const factory = SNOOKER_RULES[name];
    if (!factory) {
        throw new Error(`Unknown rules: ${name}`);
    }
    return factory();
}
