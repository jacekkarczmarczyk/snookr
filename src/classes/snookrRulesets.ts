import type { FrameState, SnookrRuleset } from './SnookrRuleset';
import { SNOOKER_SHOOTOUT, SNOOKER_SIX_REDS, SnookrSnookerRuleset } from './SnookrSnookerRuleset';

/**
 * Rules of the games by name (the "rules" of the game configuration); a new variant is a class implementing
 * SnookrRuleset added here.
 */
const RULESETS: Record<string, () => SnookrRuleset<FrameState>> = {
    snooker: () => new SnookrSnookerRuleset(),
    shootout: () => new SnookrSnookerRuleset(SNOOKER_SHOOTOUT),
    sixreds: () => new SnookrSnookerRuleset(SNOOKER_SIX_REDS),
};

export const DEFAULT_RULES = 'snooker';

export function createRuleset(name: string = DEFAULT_RULES): SnookrRuleset<FrameState> {
    const factory = RULESETS[name];
    if (!factory) {
        throw new Error(`Unknown rules: ${name}`);
    }
    return factory();
}
