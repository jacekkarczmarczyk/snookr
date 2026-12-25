// The other ways to pot a ball on a pool table for the player Claude (SNKR-108, SNKR-123): combinations, caroms, banks
// and kicks, from the state of the game only. The balls are followed for the directions of the cue ball all around with
// a few powers, by the formulas of the physics (version 2; one ball after another, not all of them at the same time); a
// way that works for a wide range of directions is worth a try. The budget of simulations of the level is not used.
// Used by scripts/claude.mjs (pots, routes, the answer of shoot).

const DEG = Math.PI / 180;
// The values of src/physics/realPhysics.ts (DEFAULT_TUNING), real units
/** Metres in a unit of the table, the speed of the cue ball (m/s) for 1 of the shot power (12 m/s for 8.5) */
const METRES = 0.02625;
const SPEED = 12 / 8.5;
/** The slowing of a sliding and of a rolling ball, the loss of the side spin (m/s²) */
const SLIDING = 0.2 * 9.81;
const ROLLING = 0.01 * 9.81;
const SIDE_LOSS = 10.9 * METRES;
const BALL_RESTITUTION = 0.95;
const CLOTH_FRICTION = 0.2;
const CUSHION_FRICTION = 0.3;
/** The height of the nose of a pool cushion over the centre of the ball, in its radii */
const NOSE = 0.28;

/** How much harder the angle off the second cushion and the next ones is to judge, as in src/claude/eyeError.ts (a test compares them) */
export const LATER_CUSHIONS = 4;

const POWERS = [8, 11, 15, 20, 27, 36];
/** The steps of the directions (degrees): the search and the measure of the window */
const STEP = 0.1;
const FINE = 0.02;
/** How many shots of the hand give the chance */
const HANDS = 100;

/**
 * How far each level sees: cushions of the cue ball, cushions of the object ball, contacts of balls till the pot; the
 * least chance worth playing (worse players try more); its hand, as in src/players/levels.ts (a test compares them): the
 * errors of the direction (degrees), of the power (a part) and of the spin, how much an awkward bridge adds, how often the shot is clearly spoiled; its
 * eye: the error of the angle off a cushion (degrees at 45°, SNKR-139)
 */
export const LEVELS = {
    amateur: { kick: 1, bank: 1, contacts: 2, worth: 0.2, aim: 0.09, aimPerPower: 5, eye: 2, power: 0.35, spin: 0.6, bridge: 2.5, blunder: 1 / 10 },
    club: { kick: 2, bank: 1, contacts: 2, worth: 0.3, aim: 0.08, aimPerPower: 2, eye: 1, power: 0.06, spin: 0.12, bridge: 1.2, blunder: 1 / 25 },
    pro: { kick: 2, bank: 2, contacts: 3, worth: 0.4, aim: 0.03, aimPerPower: 0.3, eye: 0.75, power: 0.03, spin: 0.05, bridge: 0.3, blunder: 1 / 100 },
    master: { kick: 2, bank: 2, contacts: 2, worth: 0.4, aim: 0.015, aimPerPower: 0.2, eye: 0.4, power: 0.02, spin: 0.03, bridge: 0.1, blunder: 1 / 200 },
    efren: { kick: 3, bank: 2, contacts: 3, worth: 0.4, aim: 0, aimPerPower: 0, eye: 0, power: 0, spin: 0, bridge: 0, blunder: 0 },
};

/** The rails next to the pockets by their ids (POCKET_RAILS of src/table/poolTable.ts) */
const POCKET_RAILS = [[3, 4], [1, 6], [2, 3], [1, 2], [4, 5], [5, 6]];
/** The foot pockets of one-pocket by the note of the player (footPockets of src/table/poolTable.ts) */
const FOOT_POCKETS = { left: 3, right: 2 };

/** The table and the balls as the search uses them */
export function sceneOf(state) {
    const { pool, pockets } = state.table;
    const balls = state.balls.filter(ball => !ball.potted);
    const cue = balls.find(ball => ball.type === 'white');
    // the direction out of the table through each mouth
    const middle = { x: (pool.x0 + pool.x1) / 2, y: (pool.y0 + pool.y1) / 2 };
    const mouths = pockets.filter(pocket => pocket.mouth).map((pocket) => {
        const { from, to } = pocket.mouth;
        const size = Math.hypot(to.x - from.x, to.y - from.y);
        const out = { x: (to.y - from.y) / size, y: (from.x - to.x) / size };
        const side = Math.sign((from.x - middle.x) * out.x + (from.y - middle.y) * out.y);
        return { ...pocket, out: { x: side * out.x, y: side * out.y } };
    });
    return { pool, pockets: mouths, balls, cue, maxShotPower: state.maxShotPower, legal: new Set(balls.filter(ball => ball.legalFirst).map(ball => ball.id)) };
}

/** The impact on a cushion as src/physics/cushionImpact.ts has it (a test compares them): m/s, n into the cushion */
export function cushion({ vt, vn, ut, un, w }) {
    const steps = 40;
    const noseCos = Math.sqrt(1 - NOSE * NOSE);
    const restitution = Math.max(0.6, 0.98 - 0.05 * Math.max(0, vn - 2.5));
    const impulse = vn / steps;
    let work = 0;
    let compressing = true;
    let left = 0;
    for (let k = 0; k < 6 * steps; k++) {
        const noseT = vt + ut * NOSE + w * noseCos;
        const noseUp = -vn * NOSE - un;
        const nose = CUSHION_FRICTION / Math.max(Math.sqrt(noseT * noseT + noseUp * noseUp), 3.5 * CUSHION_FRICTION * impulse);
        const frictionT = nose * noseT;
        const frictionUp = nose * noseUp;
        const clothT = vt - ut;
        const clothN = vn - un;
        const pressed = Math.max(0, NOSE + frictionUp * noseCos);
        const cloth = CLOTH_FRICTION * pressed / Math.max(Math.sqrt(clothT * clothT + clothN * clothN), 3.5 * CLOTH_FRICTION * pressed * impulse, 1e-12);
        const slowing = noseCos - frictionUp * NOSE + cloth * clothN;
        let part = impulse;
        let last = false;
        if (compressing && vn <= slowing * impulse) {
            part = vn / slowing;
        } else if (!compressing) {
            const gained = (-vn + slowing * impulse / 2) * impulse * noseCos;
            if (gained >= left) {
                const a = slowing * noseCos / 2;
                const b = -vn * noseCos;
                part = (Math.sqrt(b * b + 4 * a * left) - b) / (2 * a);
                last = true;
            } else {
                left -= gained;
            }
        }
        const before = vn;
        vt -= (frictionT + cloth * clothT) * part;
        vn -= slowing * part;
        ut -= 2.5 * (frictionT * NOSE - cloth * clothT) * part;
        un += 2.5 * (frictionUp + cloth * clothN) * part;
        w -= 2.5 * frictionT * noseCos * part;
        if (last) {
            break;
        }
        if (compressing) {
            work += (before + vn) / 2 * part * noseCos;
            if (part < impulse || vn <= 0) {
                vn = 0;
                compressing = false;
                left = restitution * restitution * work;
            }
        }
    }
    return { vt, vn, ut, un, w };
}

const speedOf = m => Math.hypot(m.vx, m.vy);

/**
 * The next straight piece of the way of a ball (the way of a sliding ball bends, so it goes in pieces): the direction,
 * the length (units) and the motion after a part of it; null: the ball stands.
 */
function piece(m) {
    const sx = m.vx - m.ux;
    const sy = m.vy - m.uy;
    const slip = Math.hypot(sx, sy);
    const speed = speedOf(m);
    if (slip > 0.004) {
        const whole = slip / (3.5 * SLIDING);
        // straight along the slip: one piece would do, but the speed changes
        const time = Math.min(whole, 0.07);
        const at = t => {
            const change = SLIDING * t / slip;
            const w = Math.sign(m.w) * Math.max(0, Math.abs(m.w) - SIDE_LOSS * t);
            return t >= whole - 1e-9
                ? { vx: m.vx - sx / 3.5, vy: m.vy - sy / 3.5, ux: m.vx - sx / 3.5, uy: m.vy - sy / 3.5, w }
                : { vx: m.vx - change * sx, vy: m.vy - change * sy, ux: m.ux + 2.5 * change * sx, uy: m.uy + 2.5 * change * sy, w };
        };
        const change = SLIDING * time * time / 2 / slip;
        const x = m.vx * time - change * sx;
        const y = m.vy * time - change * sy;
        const length = Math.hypot(x, y);
        if (length > 1e-6) {
            return { dir: { x: x / length, y: y / length }, length: length / METRES, after: part => at(time * part) };
        }
        return { dir: null, length: 0, after: () => at(time) };
    }
    if (speed < 0.01) {
        return null;
    }
    return {
        dir: { x: m.vx / speed, y: m.vy / speed },
        length: speed * speed / (2 * ROLLING) / METRES,
        after: part => {
            const v = speed * Math.sqrt(Math.max(0, 1 - part));
            const w = Math.sign(m.w) * Math.max(0, Math.abs(m.w) - SIDE_LOSS * (speed - v) / ROLLING);
            return { vx: m.vx / speed * v, vy: m.vy / speed * v, ux: m.vx / speed * v, uy: m.vy / speed * v, w };
        },
        ends: true,
    };
}

/**
 * The motion after the cushion
 *
 * @param nx the direction into the cushion, with ny
 * @param eye how much the angle was misjudged (degrees at 45°): the ball leaves turned by that
 */
function bounce(m, nx, ny, eye = 0) {
    const off = cushion({ vt: m.vy * nx - m.vx * ny, vn: m.vx * nx + m.vy * ny, ut: m.uy * nx - m.ux * ny, un: m.ux * nx + m.uy * ny, w: m.w });
    // the more askew, the harder to judge
    const turn = eye * DEG * Math.atan2(Math.abs(off.vt), Math.abs(off.vn)) / (45 * DEG);
    const away = off.vt * Math.sin(turn) + off.vn * Math.cos(turn);
    if (turn && away < -0.02 * Math.hypot(off.vt, off.vn)) {
        [off.vt, off.vn] = [off.vt * Math.cos(turn) - off.vn * Math.sin(turn), away];
        [off.ut, off.un] = [off.ut * Math.cos(turn) - off.un * Math.sin(turn), off.ut * Math.sin(turn) + off.un * Math.cos(turn)];
    }
    return { vx: off.vn * nx - off.vt * ny, vy: off.vn * ny + off.vt * nx, ux: off.un * nx - off.ut * ny, uy: off.un * ny + off.ut * nx, w: off.w };
}

/** The number of the rail at the point (table.rails of the state) */
function railAt({ x0, x1, y0, y1 }, point, axis) {
    const foot = point.y < (y0 + y1) / 2;
    if (axis === 'y') {
        return foot ? 2 : 5;
    }
    return point.x < (x0 + x1) / 2 ? (foot ? 1 : 6) : (foot ? 3 : 4);
}

/** What a ball rolling from the point in the direction meets first: a ball, a pocket, a jaw or a cushion */
function meets(scene, from, dir, radius, gone, self) {
    let best = null;
    for (const ball of scene.balls) {
        if (ball === self || gone.has(ball.id)) {
            continue;
        }
        const dx = ball.x - from.x;
        const dy = ball.y - from.y;
        const along = dx * dir.x + dy * dir.y;
        if (along <= 0) {
            continue;
        }
        const reach = ball.radius + radius;
        const aside = dx * dir.y - dy * dir.x;
        if (Math.abs(aside) >= reach) {
            continue;
        }
        const way = along - Math.sqrt(reach * reach - aside * aside);
        if (way > -0.05 && (!best || way < best.way)) {
            best = { kind: 'ball', way: Math.max(0, way), ball };
        }
    }
    const { x0, x1, y0, y1 } = scene.pool;
    const toX = dir.x > 0 ? (x1 - radius - from.x) / dir.x : dir.x < 0 ? (x0 + radius - from.x) / dir.x : Infinity;
    const toY = dir.y > 0 ? (y1 - radius - from.y) / dir.y : dir.y < 0 ? (y0 + radius - from.y) / dir.y : Infinity;
    const toRail = Math.max(0, Math.min(toX, toY));
    if (best && best.way <= toRail) {
        return best;
    }
    const at = { x: from.x + dir.x * toRail, y: from.y + dir.y * toRail };
    // across the cushion and along it
    const [n, t] = toX < toY ? ['x', 'y'] : ['y', 'x'];
    for (const pocket of scene.pockets) {
        const { from: a, to: b, radius: tip } = pocket.mouth;
        const { out } = pocket;
        const past = (from.x - a.x) * out.x + (from.y - a.y) * out.y;
        const across = ((from.x - a.x) * (b.x - a.x) + (from.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
        if (past >= 0 && across > 0 && across < 1) {
            // in the mouth already: in, or back out to the table
            if (dir.x * out.x + dir.y * out.y > 0) {
                return { kind: 'pocket', way: 0, pocket };
            }
            continue;
        }
        // the tips of the mouth on this cushion; the ball reaches the line of the cushion between them (or before them)
        const tips = [[a, b], [b, a]].filter(([p]) => (dir[n] > 0 ? p[n] > scene.pool[`${n}1`] : p[n] < scene.pool[`${n}0`]));
        if (!tips.length || tips.some(([p, other]) => (at[t] - p[t]) * (other[t] - p[t]) <= 0)) {
            continue;
        }
        const cross = dir.x * (b.y - a.y) - dir.y * (b.x - a.x);
        const way = ((a.x - from.x) * (b.y - a.y) - (a.y - from.y) * (b.x - a.x)) / cross;
        const part = ((a.x - from.x) * dir.y - (a.y - from.y) * dir.x) / cross;
        let met = way > 0 && part > 0 && part < 1 ? { kind: 'pocket', way, pocket } : { kind: 'jaw', way: toRail };
        // off the rounded tip a ball may still fall, most of all one that hangs in the mouth (SNKR-154)
        for (const p of [a, b]) {
            const along = (p.x - from.x) * dir.x + (p.y - from.y) * dir.y;
            const aside = (p.x - from.x) * dir.y - (p.y - from.y) * dir.x;
            const reach = radius + tip;
            if (along > 0 && Math.abs(aside) < reach) {
                const touch = Math.max(0, along - Math.sqrt(reach * reach - aside * aside));
                // also just behind the line of the mouth
                if (!met.tip || touch < met.way) {
                    met = { kind: 'jaw', way: touch, tip: p };
                }
            }
        }
        return best && best.way < met.way ? best : met;
    }
    return { kind: 'cushion', way: toRail, axis: toX < toY ? 'x' : 'y' };
}

/**
 * Follows the cue ball in the direction with the power: the first ball it touches, the balls potted and how, whether the
 * cue ball falls, where it stops (rest; null: not known, or it touched another ball too). Up to three contacts of balls;
 * the times of the balls are not compared.
 *
 * @param spin as the player gives it: the tip at most half the radius off the centre (src/physics/cueLaunch.ts)
 * @param eye how much each cushion on the way was misjudged (degrees at 45°): the ball leaves it turned by that from the plan
 */
export function follow(scene, from, angle, power, most, spin = { forward: 0, side: 0 }, eye = []) {
    let bounces = 0;
    const potted = [];
    const result = { first: null, cushionsBefore: 0, railsBefore: [], potted, scratch: false, rail: false, rest: null };
    const gone = new Set();
    let contacts = 0;
    const roll = (ball, start, motion, history) => {
        let at = start;
        let m = motion;
        let cushions = 0;
        let jaws = 0;
        const rails = [];
        const isCue = ball === scene.cue;
        for (let step = 0; step < 60; step++) {
            const way = piece(m);
            if (!way) {
                if (isCue && history.length < 2) {
                    result.rest = at;
                }
                return;
            }
            if (!way.dir) {
                m = way.after(1);
                continue;
            }
            const d = way.dir;
            const met = meets(scene, at, d, ball.radius, gone, ball);
            if (met.way > way.length) {
                if (way.ends) {
                    if (isCue && history.length < 2) {
                        result.rest = { x: at.x + d.x * way.length, y: at.y + d.y * way.length };
                    }
                    return;
                }
                at = { x: at.x + d.x * way.length, y: at.y + d.y * way.length };
                m = way.after(1);
                continue;
            }
            const next = way.after(met.way / way.length);
            const point = { x: at.x + d.x * met.way, y: at.y + d.y * met.way };
            if (met.kind === 'jaw') {
                if (!met.tip || ++jaws > 4) {
                    return;
                }
                if (result.first) {
                    result.rail = true;
                }
                const size = Math.hypot(met.tip.x - point.x, met.tip.y - point.y);
                const nx = (met.tip.x - point.x) / size;
                const ny = (met.tip.y - point.y) / size;
                m = bounce(next, nx, ny);
                at = { x: point.x - nx * 0.001, y: point.y - ny * 0.001 };
                continue;
            }
            if (met.kind === 'pocket') {
                if (isCue) {
                    result.scratch = true;
                } else {
                    potted.push({ ball, pocket: met.pocket, cushions, rails, history });
                }
                return;
            }
            if (met.kind === 'cushion') {
                if (result.first) {
                    result.rail = true;
                }
                cushions++;
                rails.push(railAt(scene.pool, point, met.axis));
                if (cushions > (isCue ? (result.first ? most.after ?? 2 : most.kick) : most.bank)) {
                    return;
                }
                const nx = met.axis === 'x' ? Math.sign(d.x) : 0;
                const ny = met.axis === 'y' ? Math.sign(d.y) : 0;
                m = bounce(next, nx, ny, eye[bounces++]);
                at = { x: point.x - nx * 0.001, y: point.y - ny * 0.001 };
                continue;
            }
            // two balls: the speeds along the line of the centres change, the friction throws the object ball off it
            const target = met.ball;
            if (++contacts > 3) {
                return;
            }
            const size = Math.hypot(target.x - point.x, target.y - point.y);
            const nx = (target.x - point.x) / size;
            const ny = (target.y - point.y) / size;
            const along = next.vx * nx + next.vy * ny;
            const speed = speedOf(next);
            if (along < 0.05 * speed) {
                return;
            }
            if (!result.first && isCue) {
                result.first = target;
                result.cushionsBefore = cushions;
                result.railsBefore = rails;
            }
            const impulse = (1 + BALL_RESTITUTION) / 2 * along;
            const slipT = next.vy * nx - next.vx * ny + next.w;
            const slipUp = -next.ux * nx - next.uy * ny;
            const slip = Math.hypot(slipT, slipUp);
            const friction = slip > 0 ? Math.min((9.951e-3 + 0.108 * Math.exp(-1.088 * slip)) * impulse, slip / 7) / slip : 0;
            const frictionT = friction * slipT;
            const up = 2.5 * friction * slipUp;
            const changeX = -impulse * nx + frictionT * ny;
            const changeY = -impulse * ny - frictionT * nx;
            const spin = -2.5 * frictionT;
            const move = [...history, { by: ball, to: target, cushions }];
            gone.add(target.id);
            gone.add(ball.id);
            roll(target, target, { vx: -changeX, vy: -changeY, ux: up * nx, uy: up * ny, w: spin }, move);
            roll(ball, point, { vx: next.vx + changeX, vy: next.vy + changeY, ux: next.ux + up * nx, uy: next.uy + up * ny, w: next.w + spin }, move);
            return;
        }
    };
    const v = power / 100 * scene.maxShotPower * SPEED;
    const vx = v * Math.cos(angle * DEG);
    const vy = v * Math.sin(angle * DEG);
    roll(scene.cue, from, { vx, vy, ux: 1.25 * spin.forward * vx, uy: 1.25 * spin.forward * vy, w: -1.25 * spin.side * v }, []);
    return result;
}

/** What the pot of the followed shot is called */
function kindOf(shot, pot) {
    const last = pot.history.at(-1);
    if (pot.ball === shot.first) {
        // potted by the first contact, or after it glanced off another ball
        if (pot.history.length > 1) {
            return 'kiss';
        }
        return shot.cushionsBefore ? (pot.cushions ? 'kick-bank' : 'kick') : pot.cushions ? 'bank' : 'pot';
    }
    const name = last.to === pot.ball && last.by.type === 'white' ? 'carom' : 'combo';
    return shot.cushionsBefore || pot.cushions || last.cushions || pot.history.length > 2 ? `${name}-cushion` : name;
}

/** The rails called in bank pool: those next to the pocket at the end do not count (WPA 13.5) */
function calledRails(pot) {
    const rails = [...pot.rails];
    while (rails.length && POCKET_RAILS[pot.pocket.id].includes(rails.at(-1))) {
        rails.pop();
    }
    return rails;
}

/** The route as a step of the plan, with the ways off the cushions and through other balls to draw (SNKR-151) */
export function planStep({ ball, pocket, kind = 'pot', viaBall, rails, cueRails }) {
    const plain = kind.replace(/-(cushion|bank)$/, '');
    return {
        ball,
        pocket,
        kind: plain === 'kiss' ? 'pot' : plain,
        ...(viaBall === undefined ? {} : { via: [viaBall] }),
        ...(rails?.length ? { rails } : {}),
        ...(cueRails?.length ? { cueRails } : {}),
    };
}

/**
 * The pots that count for the player: in 8-ball the own group or the 8 when it is on, in one-pocket those in the own
 * pocket (WPA 12.4), in bank pool the ball hit first, off a cushion (WPA 13.5), elsewhere any
 */
function wantedOf(state, player, scene) {
    const { name } = state.game;
    const notes = state.notes[player] ?? [];
    const legal = ball => scene.legal.has(ball.id);
    if (name === 'bank') {
        return { wanted: (pot, shot) => pot.ball === shot.first && pot.history.length === 1 && !shot.cushionsBefore && calledRails(pot).length > 0, bad: () => false, starts: legal };
    }
    if (name === 'onepocket') {
        const own = FOOT_POCKETS[notes.find(note => note.kind === 'pocket')?.side];
        const other = Object.values(FOOT_POCKETS).find(id => id !== own);
        return { wanted: pot => pot.pocket.id === own, bad: pot => pot.pocket.id === other, starts: legal };
    }
    if (!['8ball', 'heyball'].includes(name)) {
        return { wanted: () => true, bad: () => false, starts: legal };
    }
    const group = notes.find(note => note.kind === 'group')?.group;
    const own = ball => (group ? ball.number !== 8 && (ball.number < 8) === (group === 'low') : ball.number !== 8);
    const onEight = !!group && !scene.balls.some(ball => ball !== scene.cue && own(ball));
    return {
        wanted: ({ ball }) => (onEight ? ball.number === 8 : own(ball)),
        bad: ({ ball }) => ball.number === 8 && !onEight,
        starts: ball => legal(ball) && (onEight ? ball.number === 8 : own(ball)),
    };
}

/** Numbers 0 … 1, always the same ones: the same table gives the same chances */
export function randomOf(seed) {
    let state = seed;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

/** How awkward the bridge of the shot is, 0 … 1, as src/shots/cueBridge.ts has it (a test compares them, SNKR-127) */
export function bridgeTrouble(cueBall, direction, radius, rails, balls) {
    const { x: dx, y: dy } = direction;
    const near = (gap, reach) => Math.min(1, Math.max(0, 1 - gap / radius / reach));
    const across = near((dx > 0 ? cueBall.x - rails.x0 : rails.x1 - cueBall.x) - radius, 3) * Math.abs(dx);
    const along = near((dy > 0 ? cueBall.y - rails.y0 : rails.y1 - cueBall.y) - radius, 3) * Math.abs(dy);
    return balls.reduce((most, ball) => {
        const x = cueBall.x - ball.x;
        const y = cueBall.y - ball.y;
        return x * dx + y * dy > 0 && Math.abs(x * dy - y * dx) < 1.25 * radius ? Math.max(most, near(Math.hypot(x, y) - 2 * radius, 4)) : most;
    }, Math.max(across, along));
}

/**
 * The errors of the level, as executeShot of src/players/levels.ts makes those of the hand (without a side spin asked) and
 * src/claude/eyeError.ts those of the eye
 */
export function handOf(level, power, random, awkward, asked = 0) {
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const raised = 1 + level.bridge * awkward;
    const sigma = level.aim * (1 + level.aimPerPower * power / 100) * raised;
    const sign = random() < 0.5 ? -1 : 1;
    const spoiled = random() < level.blunder ? sign : 0;
    const size = random();
    const forward = asked + normal() * level.spin * raised;
    const side = normal() * level.spin * raised;
    const length = Math.max(1, Math.hypot(forward, side));
    return {
        turn: (normal() + spoiled * (6 + 6 * size)) * sigma,
        power: Math.min(100, Math.max(0.5, power * (1 + normal() * level.power + spoiled * (0.15 + 0.2 * size)))),
        spin: { forward: forward / length, side: side / length },
        eye: level.eye ? Array.from({ length: 4 }, (_, cushion) => normal() * level.eye * (cushion ? LATER_CUSHIONS : 1)) : [],
    };
}

const round = (value, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/** Whether the ball wins the frame: the 9 at any time (WPA 5.5), the 10 as the last ball (WPA 6.7) or by the rules "early" */
export function wins(state, ball, scene) {
    if (/^9ball/.test(state.game.name)) {
        return ball.number === 9;
    }
    return /^10ball/.test(state.game.name) && ball.number === 10 && (state.game.rules === 'early' || scene.balls.length === 2);
}

/**
 * How much of the chance counted here is left in the game for a ball that goes off a cushion into another one and in
 * (SNKR-123): 129 set-ups, 40 shots each with the errors of the level: club 34 % of 40 %, pro 65 % of 77 %
 */
const RAIL_FIRST_KISS = 0.85;

/**
 * The ways to pot a ball from where the cue ball is, the best first: kind (pot, combo, carom, kiss: the ball goes in
 * off another one, bank, kick and their mixes with a cushion), the ball and the pocket, via (the ball hit first), aim,
 * power, window (degrees of the direction that work) and chance (for the hand of the level). When there is no straight
 * pot: also the escapes (a legal hit off cushions).
 *
 * @param level of the player (null: as a pro)
 */
export function findRoutes(state, player, level = state.players?.[player]?.level) {
    if (!state.table?.pool) {
        return { error: 'routes work on a pool table' };
    }
    const scene = sceneOf(state);
    if (!scene.cue) {
        return { error: 'the cue ball is not on the table' };
    }
    if (state.turn.phase === 'inHand') {
        return { error: 'the cue ball is in hand: place it first (pots gives a place)' };
    }
    // what the player sees and its errors are in the state (SNKR-142), unless another level is asked for
    const { level: own, claude } = state.players?.[player] ?? {};
    const most = claude && own === level ? { ...LEVELS[claude.sees], ...claude.errors } : LEVELS[level] ?? LEVELS.pro;
    const { wanted, bad, starts } = wantedOf(state, player, scene);
    const from = { x: scene.cue.x, y: scene.cue.y };
    // the routes of a shot, by their names
    const read = (angle, power, spin, eye) => {
        const shot = follow(scene, from, angle, power, most, spin, eye);
        if (!shot.first || shot.scratch || !starts(shot.first) || shot.potted.some(bad)) {
            return [];
        }
        const pots = shot.potted.filter(pot => pot.history.length <= most.contacts && wanted(pot, shot));
        return pots.length
            ? pots.map(pot => ({ kind: kindOf(shot, pot), pot, shot, key: `${kindOf(shot, pot)}-${pot.ball.id}-${pot.pocket.id}-${shot.first.id}-${shot.cushionsBefore}` }))
            : [{ kind: 'escape', pot: null, shot, key: `escape-${shot.first.id}-${shot.cushionsBefore}` }].filter(() => shot.cushionsBefore && shot.rail);
    };
    // the runs of directions with the same route
    const best = new Map();
    let direct = false;
    for (const power of POWERS) {
        const open = new Map();
        for (let index = 0; index <= 360 / STEP; index++) {
            const angle = index * STEP;
            const now = new Map(read(angle, power).map(route => [route.key, route]));
            for (const [key, route] of now) {
                const run = open.get(key) ?? { start: angle, route };
                run.end = angle;
                open.set(key, run);
                direct ||= route.kind === 'pot';
            }
            for (const [key, run] of open) {
                if (!now.has(key) || index === 360 / STEP) {
                    open.delete(key);
                    const width = run.end - run.start + STEP;
                    // a softer shot is worth a little of the window
                    const worth = width * (1 - power / 120);
                    if (worth > (best.get(key)?.worth ?? 0)) {
                        best.set(key, { ...run, power, worth });
                    }
                }
            }
        }
    }
    const routes = [];
    for (const [key, run] of best) {
        // the edges of the window, finer
        let low = null;
        let high = null;
        for (let angle = run.start - STEP; angle <= run.end + STEP; angle += FINE) {
            if (read(angle, run.power).some(route => route.key === key)) {
                low ??= angle;
                high = angle;
            }
        }
        const window = high - low + FINE;
        const middle = (low + high) / 2;
        const { kind, pot, shot } = read(middle, run.power).find(route => route.key === key) ?? run.route;
        const target = pot?.ball ?? shot.first;
        // the hand of the level: how many of its shots do what this one should (the ball falls, whatever the way there)
        const random = randomOf(1);
        const awkward = bridgeTrouble(from, { x: Math.cos(middle * DEG), y: Math.sin(middle * DEG) }, scene.cue.radius, scene.pool, scene.balls.filter(ball => ball !== scene.cue));
        let made = 0;
        for (let shots = 0; shots < HANDS; shots++) {
            const hand = handOf(most, run.power, random, awkward);
            made += read(middle + hand.turn, hand.power, hand.spin, hand.eye).some(route => (pot ? route.pot?.ball === target && route.pot.pocket === pot.pocket : route.shot.first === target)) ? 1 : 0;
        }
        const railFirst = !!pot && pot.history.slice(1).some(step => step.by === target && step.cushions > 0);
        const chance = made / HANDS * (railFirst ? RAIL_FIRST_KISS : 1);
        routes.push({
            kind,
            ball: target.id,
            number: target.number,
            ...(pot ? { pocket: pot.pocket.id, pocketName: `${pot.pocket.along}-${pot.pocket.across}` } : {}),
            ...(shot.first === target ? {} : { via: shot.first.number ?? shot.first.id, viaBall: shot.first.id }),
            ...(shot.cushionsBefore ? { cushions: shot.cushionsBefore, cueRails: shot.railsBefore } : {}),
            // the rails of the ball: those to call in bank pool, elsewhere all of them, to draw the plan (SNKR-151)
            ...(pot?.rails.length ? { rails: state.game.name === 'bank' ? calledRails(pot) : pot.rails } : {}),
            aim: { x: round(from.x + Math.cos(middle * DEG) * 30, 3), y: round(from.y + Math.sin(middle * DEG) * 30, 3) },
            power: run.power,
            window: round(window),
            chance: round(chance),
            ...(pot && wins(state, target, scene) ? { wins: true } : {}),
        });
    }
    routes.sort((a, b) => b.chance + (b.wins ? 0.25 : 0) - a.chance - (a.wins ? 0.25 : 0));
    const pots = routes.filter(route => route.kind !== 'escape' && route.chance >= 0.1);
    return { routes: pots, worth: most.worth, escapes: direct ? [] : routes.filter(route => route.kind === 'escape').slice(0, 3) };
}

/**
 * Whether the pot wins the frame and there is nothing to think about any more (SNKR-154): a likely straight pot of the last
 * ball, or of the 8 when it is on. With the cue ball in hand it has no chance yet, only the difficulty.
 */
export function isLastPot(state, player, choice) {
    const { name } = state.game;
    if (!choice || (choice.kind ?? 'pot') !== 'pot' || ['straight', 'bank', 'onepocket'].includes(name)) {
        return false;
    }
    if (choice.chance === undefined ? !choice.place || choice.difficulty > 0.5 : choice.chance < 0.5) {
        return false;
    }
    const left = state.balls.filter(ball => !ball.potted && ball.type !== 'white');
    if (left.length === 1) {
        return true;
    }
    const group = (state.notes[player] ?? []).find(note => note.kind === 'group')?.group;
    return ['8ball', 'heyball'].includes(name) && choice.number === 8 && !!group && !left.some(ball => ball.number !== 8 && (ball.number < 8) === (group === 'low'));
}

/**
 * What to play (SNKR-108, SNKR-123): the straight pots (findPots, the best first; they get their chance here) against
 * the other routes. A route goes first when it wins the frame with a good chance, or when no straight pot is likely;
 * null: nothing is likely, a safety is better.
 *
 * @param all what findRoutes gives, with the straight pots
 * @param worth the least chance worth playing before a safety (findRoutes gives it for the level)
 * @returns the straight pots with the chance, the other routes, the choice
 */
export function choose(straight, all, worth = LEVELS.pro.worth) {
    const pots = straight.map(pot => {
        const same = all.find(route => route.kind === 'pot' && route.ball === pot.ball && route.pocket === pot.pocket);
        return same ? { ...pot, chance: same.chance, ...(same.wins ? { wins: true } : {}) } : pot;
    });
    // a ball that hangs in the jaws falls at a cut too thin for findPots
    pots.push(...all.filter(route => route.kind === 'pot' && !straight.some(pot => route.ball === pot.ball && route.pocket === pot.pocket)));
    const routes = all.filter(route => route.kind !== 'pot');
    const winner = [...pots, ...routes].filter(each => each.wins && each.chance >= 0.5).sort((a, b) => b.chance - a.chance)[0];
    // a pot without a chance: the search did not see it go in
    const pot = pots.find(each => (each.chance ?? 0) >= worth);
    const route = routes.find(each => each.chance >= worth);
    const choice = winner ?? pot ?? route ?? null;
    return { pots, routes, choice };
}
