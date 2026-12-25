// What Claude is offered to play on a pool table, from the state of the game only: for scripts/claude.mjs and for the
// desktop app (src/claude/app).

import { endsHidden, findPositions } from './claudePosition.mjs';
import { choose, findRoutes, isLastPot } from './claudeRoutes.mjs';
import { findHit, findPots } from './claudeShots.mjs';

/** So many places of the cue ball in hand are shown before a shot */
const SHOWN_PLACES = 3;

/** The best pots with the cue ball in hand, each from another place */
export function bestPlaces(pots) {
    const best = [];
    for (const pot of pots) {
        if (best.length < SHOWN_PLACES && best.every(({ place }) => Math.hypot(place.x - pot.place.x, place.y - pot.place.y) > 4)) {
            best.push(pot);
        }
    }
    return best;
}

/**
 * What there is to play on a pool table: the straight pots, the other routes (none with the cue ball in hand), the
 * choice of them, a legal hit without a pot: straight, else the surest way off cushions, and the hangers (SNKR-219): the
 * ball of the opponent goes in and the own one stays by the pocket. The choice is played on a safety (onSafety) when it
 * leaves nothing to pot and the opponent snookered (SNKR-166).
 *
 * @returns considered: the shots the cue may show while the player thinks (SNKR-140), with the cue ball in hand from the
 * best places (SNKR-162)
 */
export function offersOf(state, player) {
    const { pots = [] } = findPots(state, player);
    const { straight = pots, routes: all = [], hangers = [], escapes = [], worth } = findRoutes(state, player, undefined, pots);
    const { hit = null } = findHit(state, player);
    const escape = escapes[0] && { ball: escapes[0].ball, number: escapes[0].number, aim: escapes[0].aim, power: escapes[0].power, cushions: escapes[0].cushions };
    const chosen = choose(straight, all, worth);
    if (chosen.choice && endsHidden(state, player, chosen.choice)) {
        const { choice } = chosen;
        chosen.choice = { ...choice, onSafety: true };
        chosen.pots = chosen.pots.map(pot => (pot === choice ? chosen.choice : pot));
        chosen.routes = chosen.routes.map(route => (route === choice ? chosen.choice : route));
    }
    let considered = [];
    if (state.turn.phase === 'inHand') {
        // the place, the power and the spin for the next ball too (SNKR-212)
        chosen.pots = findPositions(state, player) ?? straight;
        chosen.choice = chosen.pots[0] ?? null;
        considered = bestPlaces(chosen.pots).map(({ aim, power, spin, place }) => ({ aimAt: aim, power, ...(spin ? { spin } : {}), cueBallAt: place }));
    } else if (['bank', 'onepocket'].includes(state.game.name)) {
        // a straight pot that does not count there has no chance
        chosen.pots = chosen.pots.filter(pot => pot.chance !== undefined);
    }
    if (state.turn.phase === 'aiming') {
        considered = [...chosen.pots.slice(0, 2), ...chosen.routes.slice(0, 2), hit].filter(Boolean).map(({ aim, power, spin }) => ({ aimAt: aim, power, ...(spin ? { spin } : {}) }));
    }
    return { ...chosen, hangers, last: isLastPot(state, player, chosen.choice), hit: hit?.cushions === 0 ? hit : escape ?? hit, considered };
}
