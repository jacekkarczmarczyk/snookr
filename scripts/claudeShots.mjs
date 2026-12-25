// Quick shots for the player Claude on a pool table (SNKR-104), from the state of the game only (what `state` gives):
// the clean pots of a legal ball (with the cue ball in hand also where to put it) and a legal hit of a ball on (straight
// at it, else off one cushion). Plain geometry, no simulation: the turn takes one command. Used by scripts/claude.mjs
// (pots, hit).

/** The distance of the point p from the segment a-b */
export function segmentDistance(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function tableOf(state) {
    const balls = state.balls.filter(ball => !ball.potted);
    const cue = balls.find(ball => ball.type === 'white');
    if (!state.table.pool) {
        return { error: 'pots and hit work on a pool table (snooker: by the geometry of the skill)' };
    }
    if (!cue) {
        return { error: 'the cue ball is not on the table' };
    }
    return { balls, cue, pool: state.table.pool, R: cue.radius, D: 2 * cue.radius };
}

/** The balls the player may pot now: legal first; in 8-ball and heyball the own group, the 8 when it is on */
export function targetsOf(state, player, balls) {
    const targets = balls.filter(ball => ball.legalFirst && ball.type !== 'white');
    const group = state.notes[player]?.find(note => note.kind === 'group')?.group;
    if (['8ball', 'heyball'].includes(state.game.name) && group) {
        const own = targets.filter(ball => ball.number !== 8 && (group === 'low' ? ball.number < 8 : ball.number > 8));
        return own.length ? own : targets.filter(ball => ball.number === 8);
    }
    return targets;
}

/** The least room between the ball and the jaws for a pot */
const LEAST_ROOM = 0.15;

/**
 * The point on the mouth of the pocket with the most room from both jaws, for the ball; the middle of the pocket for a ball
 * that stands in the mouth, or behind it, already
 */
function pocketPoint(pocket, ball, R) {
    const mouth = pocket.mouth;
    const middle = { x: (mouth.from.x + mouth.to.x) / 2, y: (mouth.from.y + mouth.to.y) / 2 };
    const depth = Math.hypot(pocket.x - middle.x, pocket.y - middle.y);
    const before = ((middle.x - ball.x) * (pocket.x - middle.x) + (middle.y - ball.y) * (pocket.y - middle.y)) / depth;
    const width = Math.hypot(mouth.to.x - mouth.from.x, mouth.to.y - mouth.from.y);
    if (before < R && Math.hypot(ball.x - middle.x, ball.y - middle.y) < width / 2) {
        // it may lean on a jaw: it falls all the same
        return { P: { x: pocket.x, y: pocket.y }, room: LEAST_ROOM };
    }
    let best = null;
    for (let i = 1; i < 20; i++) {
        const t = i / 20;
        const P = { x: mouth.from.x + (mouth.to.x - mouth.from.x) * t, y: mouth.from.y + (mouth.to.y - mouth.from.y) * t };
        const room = Math.min(segmentDistance(mouth.from, ball, P), segmentDistance(mouth.to, ball, P)) - R - mouth.radius;
        if (!best || room > best.room) {
            best = { P, room };
        }
    }
    return best;
}

/** The open ways of the ball into the pockets: no other ball between it and the mouth (u: the direction, P: the point there) */
export function lanesOf(state, ball, balls) {
    const D = 2 * ball.radius;
    const lanes = [];
    for (const pocket of state.table.pockets) {
        const point = pocketPoint(pocket, ball, ball.radius);
        if (!point || point.room < LEAST_ROOM) {
            continue;
        }
        const { P, room } = point;
        const distance = Math.hypot(P.x - ball.x, P.y - ball.y);
        const u = { x: (P.x - ball.x) / distance, y: (P.y - ball.y) / distance };
        if (!balls.some(other => other !== ball && other.type !== 'white' && segmentDistance(other, ball, P) < D)) {
            lanes.push({ ball, pocket, distance, room, u, ghost: { x: ball.x - u.x * D, y: ball.y - u.y * D } });
        }
    }
    return lanes;
}

/** Where the cue ball in hand may go (a grid in the zone, off the other balls); the cue ball itself when not in hand */
function placesOf(state, { balls, cue, pool, R }) {
    if (state.turn.phase !== 'inHand') {
        return [cue];
    }
    const zone = state.turn.inHandZone;
    if (zone === 'breakEnds' && pool.breakEnds) {
        // the break of heyball: on the head string near the side cushions
        const { x0, x1 } = pool.breakEnds;
        return [x0, x0 - 1.5, x1 + 1.5, x1].map(x => ({ x, y: pool.headStringY }));
    }
    const kitchen = zone === 'kitchen' || zone === 'breakBox';
    const [x0, x1] = zone === 'breakBox' && pool.breakBox ? [pool.breakBox.x0, pool.breakBox.x1] : [pool.x0 + 2.5, pool.x1 - 2.5];
    const places = [];
    for (let x = x0; x <= x1; x += 1.5) {
        for (let y = (kitchen ? pool.headStringY : pool.y0) + 2.5; y <= pool.y1 - 2.5; y += 1.5) {
            if (balls.every(other => other === cue || Math.hypot(other.x - x, other.y - y) > 2.3 * R)) {
                places.push({ x, y });
            }
        }
    }
    return places;
}

/**
 * The free roll of the cue ball (SNKR-136, physics v2, measured in the game): the way it runs to a stop is ROLL · p²
 * diameters, p in % of the strongest shot (1 – 8 %: 0.36 D at 1 %, 22 D at 8 %).
 */
export const ROLL = 0.35;

/**
 * What the object ball takes of the cue ball's way (SNKR-136): on the line the object runs TRANSFER of the way the cue
 * has left at the contact, at a cut θ it runs TRANSFER · cos²θ (measured at 6 – 12 %, cuts 22 – 60°, within a few %).
 */
export const TRANSFER = 0.44;

/**
 * The energy the cue ball keeps after one cushion (SNKR-136, measured on the bands of physics v2: 0.32 – 0.38 of the free
 * roll that is left at the cushion, from 6 to 12 %).
 */
export const CUSHION_KEPT = 0.35;

/**
 * The power of a pot (%): the least power that pots the object ball, measured by bisection on 90 pots (SNKR-136: the
 * mean error of the model is ×1.01 with no margin), plus 15 % for the error of the hand. The cue ball's way to the
 * contact (cueDiameters) comes first, then the object's way to the mouth of the pocket (objectDiameters).
 */
export function potPower(cut, objectDiameters, cueDiameters) {
    const cos2 = Math.cos(cut * Math.PI / 180) ** 2;
    const least = Math.sqrt((objectDiameters / (TRANSFER * cos2) + cueDiameters) / ROLL);
    return Math.min(45, Math.max(3, 1.15 * least));
}

/**
 * How much over the least power a hit without a pot is played. Fair hits of 81 straight ones (×1 / 1.15 / 1.3): club 41 /
 * 89 / 98 %, pro 39 / 97 / 100 %; of 26 off a cushion (×1 / 1.3 / 1.5 / 1.8): club 28 / 44 / 50 / 48 %, pro 35 / 52 / 60 /
 * 51 % (harder ones leave the way counted and touch another ball first).
 */
export const HIT_MARGIN = 1.3;
export const KICK_MARGIN = 1.5;

/**
 * The power of a hit of a ball on straight (%) with no pot: the cue ball reaches the ball, and the ball runs on to a
 * cushion (rail after the contact, WPA 3.3: without it the shot is a foul); `railDiameters` is the way to that cushion.
 * With HIT_MARGIN: the least power stopped the ball short of the cushion in half of the shots.
 */
function hitPower(diameters, railDiameters) {
    return Math.min(45, Math.max(3, HIT_MARGIN * Math.sqrt((diameters - 1 + railDiameters / TRANSFER) / ROLL)));
}

/**
 * The way (in units) from the ball along the direction u to the cushion of the pool table (the centre of the ball); 0 in the
 * jaws of a pocket, behind the line of the cushion
 */
function railUnits(ball, u, pool, R) {
    let best = Infinity;
    if (u.x > 1e-9) best = Math.min(best, (pool.x1 - R - ball.x) / u.x);
    if (u.x < -1e-9) best = Math.min(best, (pool.x0 + R - ball.x) / u.x);
    if (u.y > 1e-9) best = Math.min(best, (pool.y1 - R - ball.y) / u.y);
    if (u.y < -1e-9) best = Math.min(best, (pool.y0 + R - ball.y) / u.y);
    return Math.max(0, best);
}

/**
 * The clean pots of the player, the best first: no ball on the way of the cue ball to the ghost nor of the object ball
 * to the mouth, the cut up to 55°; with the cue ball in hand from the best places of the zone (a cut of about 15°,
 * about 8 diameters, off the cushions).
 */
export function findPots(state, player) {
    const { pots, error } = findAllPots(state, player);
    if (error) {
        return { error };
    }
    // one entry a ball and pocket (in hand: the best place)
    const seen = new Set();
    return { pots: pots.filter(pot => !seen.has(`${pot.ball}-${pot.pocket}`) && seen.add(`${pot.ball}-${pot.pocket}`)) };
}

/** The clean pots from every place the cue ball may go to, the best first */
export function findAllPots(state, player) {
    const table = tableOf(state);
    if (table.error) {
        return table;
    }
    const { balls, cue, pool, R, D } = table;
    const inHand = state.turn.phase === 'inHand';
    const places = placesOf(state, table);
    const pots = [];
    for (const ball of targetsOf(state, player, balls)) {
        for (const { pocket, distance, room, u, ghost } of lanesOf(state, ball, balls)) {
            for (const from of places) {
                const vx = ghost.x - from.x;
                const vy = ghost.y - from.y;
                const way = Math.hypot(vx, vy);
                if (way < 3 * R) {
                    continue;
                }
                const cut = Math.acos(Math.max(-1, Math.min(1, (vx * u.x + vy * u.y) / way))) * 180 / Math.PI;
                if (cut > 55 || balls.some(other => other !== ball && other !== cue && segmentDistance(other, from, ghost) < D)) {
                    continue;
                }
                const edge = Math.min(from.x - pool.x0, pool.x1 - from.x, from.y - pool.y0, pool.y1 - from.y) / D;
                const objectDiameters = distance / D;
                const cueDiameters = way / D;
                const ease = inHand ? Math.abs(cut - 15) / 60 + Math.abs(cueDiameters - 8) / 25 : cut / 60;
                const score = ease + objectDiameters / 30 + (inHand ? 0 : cueDiameters / 40) + (edge < 1.5 ? 0.3 : 0) + (pocket.along === 'middle' ? 0.1 : 0) - room * 0.1;
                pots.push({
                    ball: ball.id,
                    number: ball.number,
                    pocket: pocket.id,
                    pocketName: `${pocket.along}-${pocket.across}`,
                    aim: { x: round(ghost.x), y: round(ghost.y) },
                    ...(inHand ? { place: { x: round(from.x, 2), y: round(from.y, 2) } } : {}),
                    cut: round(cut, 1),
                    objectDiameters: round(objectDiameters, 1),
                    cueDiameters: round(cueDiameters, 1),
                    power: round(potPower(cut, objectDiameters, cueDiameters), 1),
                    difficulty: round(Math.min(1, 0.1 + cut / 70 + objectDiameters / 60), 2),
                    score,
                });
            }
        }
    }
    pots.sort((a, b) => a.score - b.score);
    for (const pot of pots) {
        delete pot.score;
    }
    return { pots };
}

/**
 * A legal hit of a ball on, no pot: straight at it when the way is clear (a thick hit, the ball goes on to a cushion),
 * else off one cushion, the shortest way (the cushion keeps about 0.7 of the speed across it: the target mirrored
 * d / KEEP behind the line the centre of the cue ball rolls along).
 */
export function findHit(state, player) {
    const table = tableOf(state);
    if (table.error) {
        return table;
    }
    const { balls, cue, pool, R, D } = table;
    const clear = (a, b, skip) => balls.every(other => other === cue || skip.includes(other) || segmentDistance(other, a, b) >= D);
    const targets = targetsOf(state, player, balls);
    for (const ball of targets) {
        if (clear(cue, ball, [ball])) {
            const distance = Math.hypot(ball.x - cue.x, ball.y - cue.y);
            const diameters = distance / D;
            const u = { x: (ball.x - cue.x) / distance, y: (ball.y - cue.y) / distance };
            const rail = railUnits(ball, u, pool, R) / D;
            return { hit: { ball: ball.id, number: ball.number, aim: { x: round(ball.x), y: round(ball.y) }, power: round(hitPower(diameters, Number.isFinite(rail) ? rail : 3), 1), cushions: 0 } };
        }
    }
    // tan(out) = tan(in) / KEEP: the mirror point lies ballOff / KEEP behind the cushion. Measured on the rolling ball
    // (routes_measure, SNKR-136, the way 12 – 25 units after the bounce, 10 – 25 %): tan(out) ≈ 1.14 · tan(in), so
    // KEEP ≈ 0.88 (the ball comes off wider than the mirror). A 4-step reading right after the bounce gave the other way
    // round (ballOff measured near the cushion, before the sliding turns the path); the far reading is the one that
    // reaches the target.
    const KEEP = 0.88;
    const rails = [
        { axis: 'x', at: pool.x0 + R }, { axis: 'x', at: pool.x1 - R },
        { axis: 'y', at: pool.y0 + R }, { axis: 'y', at: pool.y1 - R },
    ];
    let best = null;
    for (const ball of targets) {
        for (const { axis, at } of rails) {
            const other = axis === 'x' ? 'y' : 'x';
            const ballOff = ball[axis] - at;
            const cueOff = cue[axis] - at;
            if (Math.sign(ballOff) !== Math.sign(cueOff)) {
                continue;
            }
            const mirror = { [axis]: at - ballOff / KEEP, [other]: ball[other] };
            const t = cueOff / (cueOff - (mirror[axis] - at));
            const point = { [axis]: at, [other]: cue[other] + (mirror[other] - cue[other]) * t };
            // not into the mouth of a pocket: the corners (along the cushion), the middle pockets of the long cushions
            const along = point[other];
            const [start, end] = other === 'x' ? [pool.x0, pool.x1] : [pool.y0, pool.y1];
            if (along < start + 4 || along > end - 4 || (axis === 'x' && Math.abs(along - (pool.y0 + pool.y1) / 2) < 4)) {
                continue;
            }
            if (!clear(cue, point, []) || !clear(point, ball, [ball])) {
                continue;
            }
            const toCushion = Math.hypot(point.x - cue.x, point.y - cue.y) / D;
            const toBall = Math.hypot(ball.x - point.x, ball.y - point.y) / D;
            const way = toCushion + toBall;
            if (!best || way < best.way) {
                // the cushion keeps CUSHION_KEPT of the energy: what is left after it must reach the ball and run on
                const energy = toCushion + (toBall + 3 / TRANSFER) / CUSHION_KEPT;
                best = { ball: ball.id, number: ball.number, aim: { x: round(point.x), y: round(point.y) }, power: round(Math.min(40, KICK_MARGIN * Math.sqrt(energy / ROLL)), 1), cushions: 1, way };
            }
        }
    }
    if (!best) {
        return { error: 'no legal hit straight nor off one cushion' };
    }
    delete best.way;
    return { hit: best };
}

function round(value, digits = 3) {
    const scale = 10 ** digits;
    return Math.round(value * scale) / scale;
}
