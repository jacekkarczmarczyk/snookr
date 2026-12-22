import type { FrameState, Ruleset } from './Ruleset';
import { SNOOKER_SHOOTOUT, SNOOKER_SIX_REDS, SnookerRuleset } from './snooker/SnookerRuleset';

/**
 * Rules of the snooker games by name; a new variant is a class implementing Ruleset added here (the pool games
 * create their rulesets with the options of the variant).
 */
const RULESETS: Record<string, () => Ruleset<FrameState>> = {
    snooker: () => new SnookerRuleset(),
    shootout: () => new SnookerRuleset(SNOOKER_SHOOTOUT),
    sixreds: () => new SnookerRuleset(SNOOKER_SIX_REDS),
};

export const DEFAULT_RULES = 'snooker';

export function createRuleset(name: string = DEFAULT_RULES): Ruleset<FrameState> {
    const factory = RULESETS[name];
    if (!factory) {
        throw new Error(`Unknown rules: ${name}`);
    }
    return factory();
}
