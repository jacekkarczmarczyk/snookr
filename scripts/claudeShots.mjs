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
function targetsOf(state, player, balls) {
    const targets = balls.filter(ball => ball.legalFirst && ball.type !== 'white');
    const group = state.notes[player]?.find(note => note.kind === 'group')?.group;
    if (['8ball', 'heyball'].includes(state.game.name) && group) {
        const own = targets.filter(ball => ball.number !== 8 && (group === 'low' ? ball.number < 8 : ball.number > 8));
        return own.length ? own : targets.filter(ball => ball.number === 8);
    }
    return targets;
}

/** The point on the mouth of the pocket with the most room from both jaws, for the ball */
function pocketPoint(pocket, ball, R) {
    const mouth = pocket.mouth;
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
 * The power of a pot (%): the object ball to the pocket and 10 diameters on, 15 % more for the error of the hand; the
 * cut takes energy (cos²); measured in matches (SNKR-95: 6.7 % left a ball short over 14 diameters).
 */
function potPower(cut, objectDiameters, cueDiameters) {
    const cos2 = Math.cos(cut * Math.PI / 180) ** 2;
    const need = (objectDiameters + 10) * 1.15 / cos2 + cueDiameters * 0.3;
    return Math.min(45, Math.max(6, 1.45 * Math.sqrt(need / 0.65)));
}

/**
 * The clean pots of the player, the best first: no ball on the way of the cue ball to the ghost nor of the object ball
 * to the mouth, the cut up to 55°; with the cue ball in hand from the best places of the zone (a cut of about 15°,
 * about 8 diameters, off the cushions).
 */
export function findPots(state, player) {
    const table = tableOf(state);
    if (table.error) {
        return table;
    }
    const { balls, cue, pool, R, D } = table;
    const inHand = state.turn.phase === 'inHand';
    const places = placesOf(state, table);
    const pots = [];
    for (const ball of targetsOf(state, player, balls)) {
        for (const pocket of state.table.pockets) {
            const point = pocketPoint(pocket, ball, R);
            if (!point || point.room < 0.15) {
                continue;
            }
            const { P } = point;
            const distance = Math.hypot(P.x - ball.x, P.y - ball.y);
            const u = { x: (P.x - ball.x) / distance, y: (P.y - ball.y) / distance };
            if (balls.some(other => other !== ball && other !== cue && segmentDistance(other, ball, P) < D)) {
                continue;
            }
            const ghost = { x: ball.x - u.x * D, y: ball.y - u.y * D };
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
                const score = ease + objectDiameters / 30 + (inHand ? 0 : cueDiameters / 40) + (edge < 1.5 ? 0.3 : 0) + (pocket.along === 'middle' ? 0.1 : 0) - point.room * 0.1;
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
    // one entry a ball and pocket (in hand: the best place)
    const seen = new Set();
    return {
        pots: pots.filter(pot => !seen.has(`${pot.ball}-${pot.pocket}`) && seen.add(`${pot.ball}-${pot.pocket}`)).map(pot => {
            delete pot.score;
            return pot;
        }),
    };
}

/**
 * A legal hit of a ball on, no pot: straight at it when the way is clear (a thick hit, the ball goes on to a cushion),
 * else off one cushion, the shortest way (the cushion keeps about 0.7 of the speed across it: the target mirrored
 * d / 0.7 behind the line the centre of the cue ball rolls along).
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
            const diameters = Math.hypot(ball.x - cue.x, ball.y - cue.y) / D;
            return { hit: { ball: ball.id, number: ball.number, aim: { x: round(ball.x), y: round(ball.y) }, power: round(Math.min(30, Math.sqrt((diameters + 12) / 0.65)), 1), cushions: 0 } };
        }
    }
    const KEEP = 0.7;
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
            const way = (Math.hypot(point.x - cue.x, point.y - cue.y) + Math.hypot(ball.x - point.x, ball.y - point.y)) / D;
            if (!best || way < best.way) {
                best = { ball: ball.id, number: ball.number, aim: { x: round(point.x), y: round(point.y) }, power: round(Math.min(40, Math.sqrt((way * 2.2 + 10) / 0.65)), 1), cushions: 1, way };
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
