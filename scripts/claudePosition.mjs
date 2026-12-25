// The cue ball in hand for the player Claude (SNKR-212): where to put it, how hard to play and with what spin, so that the
// pot is sure and the cue ball stops with an easy pot of the next ball. The cue ball is followed as in claudeRoutes.mjs,
// with the errors of the level; no simulation of the game is used.

import { nearCutTurn } from './claudeNearCut.mjs';
import { bridgeTrouble, follow, handOf, LEVELS, normalOf, randomOf, sceneOf, wins } from './claudeRoutes.mjs';
import { findAllPots, lanesOf, potPower, segmentDistance, targetsOf } from './claudeShots.mjs';

const DEG = Math.PI / 180;

/**
 * What each level plays for the position: the powers (times the least one of the pot), the spins (forward), and how much
 * of the chance of the pot it gives up for a better place
 */
const PLAYS = {
    amateur: { powers: [1], spins: [0], gives: 0.02 },
    club: { powers: [1, 1.3, 1.7, 2.2], spins: [0, 0.6, -0.6], gives: 0.05 },
    pro: { powers: [1, 1.25, 1.6, 2, 2.6], spins: [0, 0.5, 0.9, -0.5, -0.9], gives: 0.05 },
};
PLAYS.master = PLAYS.pro;
PLAYS.efren = PLAYS.pro;

/** The hardest shot played for a position (%) */
const MOST_POWER = 60;
/** The places tried: one a step of the cut (degrees) and of the way of the cue ball (diameters) */
const CUT_STEP = 10;
const WAY_STEP = 5;
/** So many ways into a pocket are looked at closer, so many shots on each, with so many tries of the hand */
const LANES = 6;
const SHOTS = 6;
const HANDS = 80;
/** An easier next ball is better also for a hand that would pot a hard one: the least error counted (degrees) */
const LEAST_ERROR = 0.06;

/** The balls the player pots after the ball: the lowest in rotation, the own group and then the 8, else any; none: over */
function nextOf(state, player, ball, scene) {
    const left = scene.balls.filter(other => other !== ball && other !== scene.cue);
    if (!left.length || wins(state, ball, scene)) {
        return [];
    }
    if (['8ball', 'heyball'].includes(state.game.name)) {
        const group = (state.notes[player] ?? []).find(note => note.kind === 'group')?.group ?? (ball.number < 8 ? 'low' : 'high');
        const own = left.filter(({ number }) => number !== 8 && (number < 8) === (group === 'low'));
        return ball.number === 8 ? [] : own.length ? own : left.filter(({ number }) => number === 8);
    }
    // one ball on of many: a rotation game
    return scene.legal.size === 1 ? [left.reduce((least, other) => (other.number < least.number ? other : least))] : left;
}

/** How easy the best pot of the next balls is from the place for the hand of the level (0 – 1), and which ball it is */
function easeFrom(place, lanes, scene, level, onward) {
    let best = { ease: 0, ball: null };
    for (const { ball, distance, room, u, ghost } of lanes) {
        const D = 2 * ball.radius;
        const x = ghost.x - place.x;
        const y = ghost.y - place.y;
        const way = Math.hypot(x, y);
        const cos = (x * u.x + y * u.y) / way;
        if (way < 1.5 * D || cos < Math.cos(55 * DEG) || scene.balls.some(other => other !== ball && other !== scene.cue && segmentDistance(other, place, ghost) < D)) {
            continue;
        }
        const cut = Math.acos(Math.min(1, cos)) / DEG;
        const awkward = bridgeTrouble(place, { x: x / way, y: y / way }, ball.radius, scene.pool, scene.balls.filter(other => other !== scene.cue));
        const sigma = Math.hypot(level.aim * (1 + level.aimPerPower * potPower(cut, distance / D, way / D) / 100), LEAST_ERROR) * (1 + Math.max(level.bridge, 0.5) * awkward);
        // the error of the cue ball that still sends the ball into the mouth, in the errors of the hand
        const spare = room / distance * D * cos / way / DEG / sigma;
        // straight in there is no way on to the ball after it
        const ease = (1 - Math.exp(-0.5 * spare * spare)) * (onward && cut < 6 ? 0.9 : 1);
        if (ease > best.ease) {
            best = { ease, ball };
        }
    }
    return best;
}

/** Less than this of an easy pot (easeFrom) is no next ball (SNKR-166) */
const NOTHING = 0.15;

/**
 * Whether the pot is better played on a called safety (SNKR-166; 8-ball, WPA 1.7: the ball stays down, no foul, the turn
 * passes): the cue ball stops where the player has no pot of its next ball, and the opponent sees none of its own.
 */
export function endsHidden(state, player, pot) {
    const group = (state.notes[player] ?? []).find(note => note.kind === 'group')?.group;
    if (state.game.name !== '8ball' || !state.turn.callOptions?.safety || state.turn.phase !== 'aiming' || !group || pot.number === 8 || (pot.kind ?? 'pot') !== 'pot') {
        return false;
    }
    const scene = sceneOf(state);
    const { cue } = scene;
    const ball = scene.balls.find(({ id }) => id === pot.ball);
    const { level: own = null, claude } = state.players?.[player] ?? {};
    const level = { ...LEVELS[claude?.sees ?? own] ?? LEVELS.pro, ...claude?.errors, after: 4 };
    const { potted, scratch, rest } = follow(scene, cue, Math.atan2(pot.aim.y - cue.y, pot.aim.x - cue.x) / DEG, pot.power, level, pot.spin);
    if (scratch || !rest || potted.length !== 1 || potted[0].ball !== ball) {
        return false;
    }
    const after = { ...scene, balls: scene.balls.filter(other => other !== ball) };
    const ease = balls => easeFrom(rest, balls.flatMap(other => lanesOf(state, other, after.balls)), after, level, false).ease;
    const others = after.balls.filter(other => other !== cue);
    const theirs = others.filter(({ number }) => number !== 8 && (number < 8) !== (group === 'low'));
    const rivals = theirs.length ? theirs : others.filter(({ number }) => number === 8);
    // the middle of the ball and both its edges behind other balls
    const isHidden = target => {
        const way = Math.hypot(target.x - rest.x, target.y - rest.y);
        return [-1, 0, 1].every(side => {
            const point = { x: target.x - side * target.radius * (target.y - rest.y) / way, y: target.y + side * target.radius * (target.x - rest.x) / way };
            return others.some(other => other !== target && segmentDistance(other, rest, point) < 2 * other.radius);
        });
    };
    return ease(nextOf(state, player, ball, scene)) < NOTHING && rivals.every(isHidden);
}

const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;

/**
 * The pots with the cue ball in hand, the choice first, one a ball and pocket: as findPots, with the aim, the power and the
 * spin for the next ball (its number: next) and the chance for the hand of the level. null: a game where a straight pot
 * may not count, or not a pool table.
 */
export function findPositions(state, player) {
    if (!state.table?.pool || ['bank', 'onepocket'].includes(state.game.name)) {
        return null;
    }
    const scene = sceneOf(state);
    const { pots = [] } = findAllPots(state, player);
    if (!scene.cue || !pots.length) {
        return null;
    }
    const { level: own = null, claude } = state.players?.[player] ?? {};
    const sees = claude?.sees ?? own;
    const level = { ...LEVELS[sees] ?? LEVELS.pro, ...claude?.errors, after: 4 };
    const plays = PLAYS[sees] ?? PLAYS.pro;

    /** The shot followed: whether it does what it should, and how easy the next ball is */
    const play = (shot, turn, power, forward) => {
        const { lane } = shot;
        const done = follow(scene, shot.from, shot.angle + turn, power, level, { forward, side: 0 });
        const made = done.first === lane.ball && !done.scratch && done.potted.some(({ ball, pocket }) => ball === lane.ball && pocket.id === shot.pot.pocket)
            && !done.potted.some(({ ball }) => ball.number === 8 && ball !== lane.ball && ['8ball', 'heyball'].includes(state.game.name));
        return { done, made, ...(!lane.next.length ? { ease: 1, ball: null } : done.rest && !done.scratch ? easeFrom(done.rest, lane.lanes, lane.scene, level, lane.next.length + lane.after > 1) : { ease: 0, ball: null }) };
    };

    // the ways of the balls into the pockets, each with what comes after it
    const lanes = new Map();
    for (const ball of targetsOf(state, player, scene.balls)) {
        const next = nextOf(state, player, ball, scene);
        const left = scene.balls.filter(other => other !== ball);
        const after = { ...scene, balls: left };
        const nextLanes = next.flatMap(other => lanesOf(state, other, left));
        for (const { pocket } of lanesOf(state, ball, scene.balls)) {
            lanes.set(`${ball.id}-${pocket.id}`, { ball, next, lanes: nextLanes, scene: after, after: left.length - 1 - next.length, places: new Set(), shots: [] });
        }
    }
    for (const pot of pots) {
        const lane = lanes.get(`${pot.ball}-${pot.pocket}`);
        const { x, y } = pot.place;
        const side = Math.sign((pot.aim.x - x) * (lane.ball.y - pot.aim.y) - (pot.aim.y - y) * (lane.ball.x - pot.aim.x));
        const key = `${Math.round(side * pot.cut / CUT_STEP)}-${Math.round(pot.cueDiameters / WAY_STEP)}`;
        if (lane.places.has(key)) {
            continue;
        }
        const first = !lane.places.size;
        lane.places.add(key);
        const angle = Math.atan2(pot.aim.y - y, pot.aim.x - x) / DEG;
        // how sure the pot itself is from there
        const { ease: sure } = easeFrom(pot.place, lanesOf(state, lane.ball, scene.balls).filter(({ pocket }) => pocket.id === pot.pocket), scene, level, false);
        for (const times of plays.powers) {
            for (const forward of plays.spins) {
                const shot = { pot, lane, from: pot.place, angle, power: Math.min(MOST_POWER, pot.power * times), forward, plain: first && times === 1 && !forward };
                const { done, ease } = play(shot, 0, shot.power, forward);
                if (done.first === lane.ball && !done.scratch || shot.plain) {
                    lane.shots.push({ ...shot, sure, worth: sure * ease });
                }
            }
        }
    }

    const found = [];
    const best = ({ shots }) => Math.max(0, ...shots.map(({ worth }) => worth));
    for (const lane of [...lanes.values()].filter(({ shots }) => shots.length).sort((a, b) => best(b) - best(a)).slice(0, LANES)) {
        lane.shots.sort((a, b) => b.worth - a.worth);
        // the surest one too: what the others are compared with
        const surest = lane.shots.reduce((most, shot) => (shot.sure > most.sure ? shot : most));
        for (const shot of new Set([...lane.shots.slice(0, SHOTS), surest, ...lane.shots.filter(({ plain }) => plain)])) {
            // the middle of the directions that pot the ball: the friction throws it a little off the ghost
            const good = [];
            for (let turn = -1.5; turn <= 1.5; turn += 0.04) {
                if (play(shot, turn, shot.power, shot.forward).made) {
                    good.push(turn);
                }
            }
            if (!good.length) {
                continue;
            }
            shot.angle += (good[0] + good.at(-1)) / 2;
            const dir = { x: Math.cos(shot.angle * DEG), y: Math.sin(shot.angle * DEG) };
            const others = scene.balls.filter(ball => ball !== scene.cue);
            const awkward = bridgeTrouble(shot.from, dir, scene.cue.radius, scene.pool, others);
            const random = randomOf(1);
            const eyes = randomOf(2);
            let made = 0;
            let value = 0;
            for (let i = 0; i < HANDS; i++) {
                const hand = handOf(level, shot.power, random, awkward, shot.forward);
                const misjudged = level.eye ? nearCutTurn(shot.from, dir, scene.cue.radius, others, () => normalOf(eyes) * level.eye) : 0;
                const tried = play(shot, misjudged + hand.turn, hand.power, hand.spin.forward);
                made += tried.made ? 1 : 0;
                value += tried.made ? tried.ease : 0;
            }
            const { ball } = play(shot, 0, shot.power, shot.forward);
            found.push({
                chance: made / HANDS,
                value: value / HANDS,
                pot: {
                    ...shot.pot,
                    aim: { x: round(shot.from.x + dir.x * 30, 3), y: round(shot.from.y + dir.y * 30, 3) },
                    power: round(shot.power, 1),
                    ...(shot.forward ? { spin: { forward: shot.forward, side: 0 } } : {}),
                    ...(ball ? { next: ball.number } : {}),
                    chance: round(made / HANDS, 2),
                    ...(wins(state, lane.ball, scene) ? { wins: true } : {}),
                },
            });
        }
    }
    if (!found.length) {
        return null;
    }
    // sure enough first, of those the best place for the next ball
    const least = Math.max(...found.map(({ chance }) => chance)) - plays.gives;
    found.sort((a, b) => Number(b.chance >= least) - Number(a.chance >= least) || b.value - a.value);
    const seen = new Set();
    return found.map(({ pot }) => pot).filter(pot => !seen.has(`${pot.ball}-${pot.pocket}`) && seen.add(`${pot.ball}-${pot.pocket}`));
}
