#!/usr/bin/env node
// The player outside of the page (Claude) talks to the game through the bridge of the dev server (vite/claudeBridge.ts).
// Node 18+, no packages. The answers are JSON on one line.
//
//   node scripts/claude.mjs state                                  the state of the game
//   node scripts/claude.mjs shoot --aim 50,41 --power 40 [--spin 0.5,-0.2] [--show 1500] [--difficulty 0.6]
//                           [--wait 0]                             with --player it waits till the balls stop and says
//                                  what came of the shot, whose turn it is and the next pots (SNKR-137); --wait 0: does
//                                  not wait
//   node scripts/claude.mjs place 50,163                           the cue ball in hand
//   node scripts/claude.mjs call --ball 3 | --number 9 [--pocket 1] [--rails 2,5]   (--number: the pool ball's number)
//   node scripts/claude.mjs safety | pushout | extend | concede
//   node scripts/claude.mjs aim --aim 50,41 [--spin 0,0.3]         shows the cue, nothing is played
//   node scripts/claude.mjs simulate --aim 50,41 --power 40 [--spin 0,0] [--from x,y] [--path 1]
//   node scripts/claude.mjs simulate '[{"aimAt":{"x":50,"y":41},"power":40}, ...]'   what the shots would give
//   node scripts/claude.mjs say debug|plan|comment|commentary "text"   (commentary: the commentator, read aloud)
// [--plan '[{"ball":3,"pocket":1,"cueBallAt":{"x":50,"y":60}}]']   (pool: {"number":9,...} instead of "ball")
//                           [--ttl ms]                             what Claude says (plain text);
//                                  commentary: with [tags] of what is drawn at the words (SNKR-158, see
//                                  src/claude/commentaryDrawing.ts); the answer: "drawn", "notes" (what is not and why),
//                                  "voice": what was said and waiting when the words came
//   node scripts/claude.mjs voice [--drop 1]                       what the commentator says now (left: s) and what
//                                                                  waits; --drop 1 takes away the words waiting
//   node scripts/claude.mjs messages                               the log, the plans and the comments now
//   node scripts/claude.mjs records                                the recorded games (the last 20, in the browser)
//   node scripts/claude.mjs record ID [--out file.json]            a game shot by shot: the game before, what was
//                                                                  said, the shot, the result
//   node scripts/claude.mjs restore ID N                           the game as it was before the shot N of a record
//   node scripts/claude.mjs replay ID | --file record.json [--from N] [--to N] [--commentary live|replay|none]
//                                                                  the page opens the game of the record and plays it
//                                                                  again (nobody plays meanwhile)
//   node scripts/claude.mjs replay-pause | replay-resume | replay-stop | replay-status
//   node scripts/claude.mjs setup '[{"id":0,"x":30,"y":60},...]' --player P [--state '{"ballOn":9}']
//                                                                  the balls given there, the others potted (tests)
//   node scripts/claude.mjs choose 1                               answers the open question
//   node scripts/claude.mjs cmd <name> '<json args>'               any command of the API
//   node scripts/claude.mjs events [--since N] [--wait S]          the events after N
//   node scripts/claude.mjs watch [--since N] [--player P]         the events as they come, one per line (for Monitor);
//                                                                  with --player only those that matter to them, first
//                                                                  the turn that waits; from now on without --since
//   node scripts/claude.mjs wait-turn --player P [--timeout S]     waits until the player is to play or to answer
//   node scripts/claude.mjs commentate [--since N]                 for the commentator (Monitor): the table now, a line a
//                                                                  shot (what came of it, the balls at up,right, in the
//                                                                  turn of Claude what it may play), the ends of frames,
//                                                                  "quiet" when nobody speaks (SNKR-157); from now on
//                                                                  without --since
//   node scripts/claude.mjs describe                               the table in the words of commentate
//   node scripts/claude.mjs pots --player P [--top 5] [--play 1]   pool: the clean pots (aim, power, the place of the
//                                                                  cue ball in hand), the routes and the choice of
//                                                                  them; --play 1: the choice played
//   node scripts/claude.mjs routes --player P [--top 8] [--play N] pool: the combinations, caroms, banks and kicks
//                                                                  (SNKR-108, SNKR-123): kind, ball, pocket, via (the
//                                                                  ball hit first), aim, power, window (degrees),
//                                                                  chance (for the level), wins; --play N: the Nth
//   node scripts/claude.mjs hit --player P [--play 1]              pool: a legal hit of a ball on (straight or off one
//                                                                  cushion), no pot; --play 1 waits as shoot does (pots
//                                                                  too)
//
// Every command takes --player P (the player who gives it: 0 or 1) and --port N (or SNOOKR_PORT, 5173).

import { concerns, isSettled, isTurnOf, silenceWatch, waitingEvent, watchFilter, withNumbers } from './claudeWatch.mjs';

const HEADERS = { 'x-snookr-claude': '1', 'content-type': 'application/json' };

function parse(argv) {
    const positional = [];
    const options = {};
    for (let index = 0; index < argv.length; index++) {
        const arg = argv[index];
        if (arg.startsWith('--')) {
            options[arg.slice(2)] = argv[index + 1];
            index++;
        } else {
            positional.push(arg);
        }
    }
    return { positional, options };
}

const { positional, options } = parse(process.argv.slice(2));
const [command, ...rest] = positional;
const port = Number(options.port ?? process.env.SNOOKR_PORT ?? 5173);
const base = `http://localhost:${port}/__claude`;
const player = options.player === undefined ? undefined : Number(options.player);

function numbers(text, name) {
    const values = String(text ?? '').split(',').map(Number);
    if (!text || values.some(Number.isNaN)) {
        fail(`${name}: numbers separated with a comma, e.g. 50,41`);
    }
    return values;
}

function point(text, name) {
    const [x, y] = numbers(text, name);
    return { x, y };
}

function fail(error) {
    console.log(JSON.stringify({ ok: false, error }));
    process.exit(1);
}

async function request(path, init = {}) {
    let response;
    try {
        response = await fetch(`${base}${path}`, { ...init, headers: HEADERS });
    } catch {
        fail(`the dev server does not answer on port ${port}: npm run dev`);
    }
    return response;
}

async function json(path, init) {
    const response = await request(path, init);
    const body = await response.json();
    console.log(JSON.stringify(body));
    if (!body.ok) {
        process.exit(1);
    }
    return body;
}

/**
 * A command of the player. While the players hold Claude back (SNKR-153) it waits and is given again when Claude may play,
 * not longer than HOLD_TIME: then the watch tells the turn again.
 */
async function cmd(name, args) {
    const init = { method: 'POST', body: JSON.stringify({ cmd: name, args, player }) };
    const deadline = Date.now() + HOLD_TIME;
    for (;;) {
        const body = await (await request('/cmd', init)).json();
        if (!body.ok && String(body.error).startsWith('Claude is held back') && Date.now() < deadline) {
            do {
                await new Promise(resolve => setTimeout(resolve, 1000));
            } while ((await stateNow())?.turn?.phase === 'held' && Date.now() < deadline);
            continue;
        }
        console.log(JSON.stringify(body));
        if (!body.ok) {
            process.exit(1);
        }
        return body;
    }
}

/** How long a command waits till Claude may play (ms): shorter than a command of a shell may take */
const HOLD_TIME = 90000;

/** Who waits for the events, for the page (SNKR-102: it shows whether Claude plays for the player) */
const client = player === undefined ? '' : `&client=${player}`;

/** The number of the last event of the bridge */
async function lastSeq() {
    return (await (await request(`/events?since=${Number.MAX_SAFE_INTEGER}`)).json()).last;
}

async function stateNow() {
    return (await (await request(`/state${player === undefined ? '' : `?player=${player}`}`)).json())?.state;
}

/** What to do with a likely pot of the last ball (SNKR-154) */
const LAST_BALL = 'STILL YOUR TURN and the last ball, a likely pot: play it at once with pots --play 1, no simulations, no planning';

/** How long a shot may take till the balls stop and the next turn comes (ms) */
const SHOT_TIME = 45000;

/**
 * The shot, and what came of it (SNKR-137): the player who gets the result, whose turn it is and the next pots with
 * the answer goes on playing; told only later by an event, a model tends to end its answer and the game waits.
 */
async function shoot(shot) {
    if (player === undefined || options.wait === '0') {
        await cmd('shoot', shot);
        return;
    }
    let since = await lastSeq();
    await cmd('shoot', shot);
    const deadline = Date.now() + SHOT_TIME;
    const events = [];
    while (!isSettled(events) && Date.now() < deadline) {
        const { events: more, last } = await (await request(`/events?since=${since}&wait=5${client}`)).json();
        since = last;
        events.push(...more);
        // no event for some seconds: the turn may be there without one
        if (!more.length && events.some(event => event.type === 'shotCompleted') && isTurnOf(await stateNow(), player)) {
            break;
        }
    }
    const state = await stateNow();
    const own = events.find(event => event.type === 'shotCompleted');
    const result = own && withNumbers(own, state?.balls);
    const over = events.find(event => event.type === 'matchOver');
    const yourTurn = !over && isTurnOf(state, player);
    const next = { phase: state?.turn?.phase };
    if (yourTurn && next.phase === 'question') {
        next.question = state.question;
    } else if (yourTurn && state.table?.pool) {
        const { pots, routes, choice, hit, last } = await offers(state);
        Object.assign(next, { ...(last ? { last } : {}), pots: pots.slice(0, 3), routes: routes.slice(0, 3), choice: named(choice), ...(pots.length ? {} : { hit }) });
    }
    console.log(JSON.stringify({
        ok: true,
        result: result ? {
            potted: result.pottedNumbers ?? result.potted, first: result.firstNumber ?? result.firstTouched, foul: result.foul,
            message: result.message?.kind ?? null, points: result.points,
        } : null,
        ...(events.some(event => event.type === 'frameOver') ? { frameOver: events.find(event => event.type === 'frameOver') } : {}),
        ...(over ? { matchOver: over.winner } : {}),
        yourTurn,
        ...next,
        todo: yourTurn
            ? (next.phase === 'question' ? 'answer the question now (choose)' : next.last ? LAST_BALL : 'STILL YOUR TURN: play the next shot now, in this answer')
            : over ? 'the match is over' : next.phase === 'held' ? 'you are held back: the watch wakes you when you may play' : result ? 'not your turn: the watch wakes you' : 'the balls still roll: ask for the state',
    }));
}

/**
 * What there is to play on a pool table: the straight pots, the other routes (none with the cue ball in hand), the
 * choice of them, and a legal hit without a pot: straight, else the surest way off cushions.
 */
async function offers(state) {
    const [{ findHit, findPots }, { choose, findRoutes, isLastPot }] = await Promise.all([import('./claudeShots.mjs'), import('./claudeRoutes.mjs')]);
    const { pots: straight = [] } = findPots(state, player);
    const { routes: all = [], escapes = [], worth } = findRoutes(state, player);
    const { hit = null } = findHit(state, player);
    const escape = escapes[0] && { ball: escapes[0].ball, number: escapes[0].number, aim: escapes[0].aim, power: escapes[0].power, cushions: escapes[0].cushions };
    const chosen = choose(straight, all, worth);
    if (state.turn.phase === 'inHand') {
        chosen.choice = straight[0] ?? null;
        if (state.turn.player === player) {
            // the cue ball is carried to the best places while the player thinks (SNKR-162)
            const shots = bestPlaces(straight).map(({ aim, power, place }) => ({ aimAt: aim, power, cueBallAt: place }));
            if (shots.length) {
                await request('/cmd', { method: 'POST', body: JSON.stringify({ cmd: 'consider', args: { shots }, player }) });
            }
        }
    } else if (['bank', 'onepocket'].includes(state.game.name)) {
        // a straight pot that does not count there has no chance
        chosen.pots = chosen.pots.filter(pot => pot.chance !== undefined);
    }
    if (state.turn.phase === 'aiming' && (state.turn.player === player)) {
        // the cue on the table goes over them while the player thinks (SNKR-140); a page without it plays all the same
        const shots = [...chosen.pots.slice(0, 2), ...chosen.routes.slice(0, 2), hit].filter(Boolean).map(({ aim, power }) => ({ aimAt: aim, power }));
        if (shots.length) {
            await request('/cmd', { method: 'POST', body: JSON.stringify({ cmd: 'consider', args: { shots }, player }) });
        }
    }
    return { ...chosen, last: isLastPot(state, player, chosen.choice), hit: hit?.cushions === 0 ? hit : escape ?? hit };
}

/** The best pots with the cue ball in hand, each from another place */
function bestPlaces(pots) {
    const best = [];
    for (const pot of pots) {
        if (best.length < SHOWN_PLACES && best.every(({ place }) => Math.hypot(place.x - pot.place.x, place.y - pot.place.y) > 4)) {
            best.push(pot);
        }
    }
    return best;
}

/** So many places of the cue ball in hand are shown before a shot, and how long one of them takes (ms) */
const SHOWN_PLACES = 3;
const PLACE_TIME = 2600;

/** The choice in short: it is on one of the lists */
function named(choice) {
    return choice && { kind: choice.kind ?? 'pot', number: choice.number, pocket: choice.pocket, ...(choice.via === undefined ? {} : { via: choice.via }), chance: choice.chance, ...(choice.wins ? { wins: true } : {}) };
}

/** Plays a pot or a route: the cue ball placed, the call, the plan said, the shot */
async function playPot(state, pot, places = 0) {
    if (pot.place) {
        // the places shown are seen first; one alone is where the ball goes anyway
        if (places > 1) {
            await new Promise(resolve => setTimeout(resolve, places * PLACE_TIME));
        }
        await cmd('placeCueBall', pot.place);
    }
    if (state.turn.callOptions?.pocket) {
        await cmd('call', { ball: pot.ball, pocket: pot.pocket, ...(state.turn.callOptions.rails ? { rails: pot.rails } : {}) });
    }
    const { planStep } = await import('./claudeRoutes.mjs');
    const how = pot.kind ? `${pot.kind}${pot.via === undefined ? '' : ` off the ${pot.via}`}` : `${Math.round(pot.cut)}°`;
    await cmd('say', { kind: 'plan', text: `${pot.number ?? pot.ball} → ${pot.pocketName}, ${how}`, plan: [planStep(pot)] });
    await shoot({ aimAt: pot.aim, power: pot.power, spin: { forward: 0, side: 0 }, showFor: 400, difficulty: pot.difficulty ?? Math.max(0.5, 1 - pot.chance) });
}

async function watch() {
    const since = options.since === undefined ? await lastSeq() : Number(options.since);
    if (options.since === undefined && player !== undefined) {
        // the turn that waits already: its event is over
        const waiting = waitingEvent(await stateNow(), player);
        if (waiting) {
            console.log(JSON.stringify(waiting));
        }
    }
    const response = await request(`/stream?since=${since}${client}`);
    if (!response.ok) {
        console.log(await response.text());
        process.exit(1);
    }
    const filter = watchFilter(player);
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines.filter(Boolean)) {
            const event = filter(JSON.parse(line));
            if (event) {
                const shot = event.type === 'shotCompleted' || event.lastShot;
                console.log(JSON.stringify(shot ? withNumbers(event, (await stateNow())?.balls) : event));
            }
        }
    }
}

/** What the page says of the table for the commentator: the balls, what Claude may play, the places by the names */
async function describe() {
    const body = await (await request('/cmd', { method: 'POST', body: JSON.stringify({ cmd: 'describe' }) })).json();
    return body.ok ? body : { balls: '', options: [], places: {} };
}

/** The table in a line of the commentator: whose turn, the balls, the frames, what Claude may play */
function situation(state, table) {
    const next = state.players[state.turn.player];
    return [
        `next ${next.name}${next.level ? ` (${next.level})` : ' (human: no hints, no drawing)'} ${state.turn.phase}`,
        table.balls,
        `score ${state.players.map(each => each.score).join('-')}, frames ${state.players.map(each => each.frames).join('-')} of ${state.raceTo}`,
        ...(next.level && table.options.length ? [`CAN PLAY ${table.options.join(' | ')}`] : []),
    ].filter(Boolean);
}

/** The name of a ball as in the tags of the commentator (ballName of src/claude/commentaryDrawing.ts) */
const nameOf = ball => (!ball ? 'none' : ball.type === 'white' ? 'the cue ball' : String(ball.number ?? (ball.type === 'red' ? `r${ball.id}` : ball.type)));

/**
 * For the commentator (SNKR-83, SNKR-158): the table now, then a line a shot (what was called, what went in, the first
 * ball hit, a foul, why the visit is over, the balls moved, whose turn it is, the balls, and what Claude may play), the
 * end of a frame and of the match. Of every player, Claude or not; the plan of Claude is not told: the commentator sees
 * what anybody watching does. When nobody speaks for a while and a player thinks, a line "quiet" (SNKR-157): without it
 * nothing wakes the commentator till the next shot.
 */
async function commentate() {
    const since = options.since === undefined ? await lastSeq() : Number(options.since);
    const response = await request(`/stream?since=${since}&client=commentator`);
    if (!response.ok) {
        console.log(await response.text());
        process.exit(1);
    }
    /** What was called for the shot, and where the balls were before it */
    let called = null;
    let places = {};
    const silence = silenceWatch(Date.now());
    const tell = (line) => {
        silence.told(Date.now());
        console.log(line);
    };
    const tellNow = async (word) => {
        const [state, table] = [await stateNow(), await describe()];
        // not while the balls roll (the line of the shot comes), while Claude is held back or without a match
        if (state?.balls?.length && ['aiming', 'inHand', 'question'].includes(state.turn.phase)) {
            places = table.places;
            tell([word, ...situation(state, table)].join(' | '));
        }
    };
    await tellNow('now');
    let asking = false;
    const quiet = setInterval(async () => {
        if (!asking && silence.isDue(Date.now())) {
            asking = true;
            await tellNow('quiet: say something');
            asking = false;
        }
    }, 1000);
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines.filter(Boolean)) {
            const event = JSON.parse(line);
            if (event.type === 'said' && event.message.kind === 'commentary') {
                silence.said(event.message.text, Date.now());
            } else if (event.type === 'shotStarted') {
                called = (await stateNow())?.turn?.call ?? null;
            } else if (event.type === 'shotCompleted') {
                const [state, table] = [await stateNow(), await describe()];
                if (!state?.balls) {
                    tell(`#${event.seq} shot of the player ${event.player} (no state)`);
                    continue;
                }
                const shooter = state.players[event.player];
                tell([
                    `#${event.seq} ${shooter.name}${shooter.level ? ` (${shooter.level})` : ''}`,
                    ...shotWords(event, state, called, movedBalls(places, table.places)),
                    ...(event.winner === null ? situation(state, table) : []),
                ].join(' | '));
                called = null;
                places = table.places;
            } else if (event.type === 'frameOver' || event.type === 'matchOver') {
                const players = (await stateNow())?.players;
                tell(`${event.type}: ${players?.[event.winner]?.name ?? `player ${event.winner}`} wins${event.frames ? `, frames ${event.frames.join('-')}` : ''}`);
            }
        }
    }
    clearInterval(quiet);
}

/** What came of the shot, in words */
function shotWords(event, state, called, moved) {
    const potted = event.potted.map(id => state.balls[id]);
    const pocket = called?.pocket === undefined ? null : state.table.pockets[called.pocket];
    const inOff = potted.some(ball => ball?.type === 'white');
    const over = event.winner === null && state.turn.player !== event.player && !['question', 'waiting'].includes(state.turn.phase);
    return [
        called?.safety ? 'called a safety' : called?.pushOut ? 'called a push out' : called?.ball === undefined ? '' : `called ${nameOf(state.balls[called.ball])}${pocket ? `>${pocket.along[0]}${pocket.across[0]}` : ''}`,
        `potted ${potted.map(nameOf).join(', ') || 'nothing'}`,
        event.firstTouched === null ? 'hit no ball' : `first hit ${nameOf(state.balls[event.firstTouched])}`,
        event.points.some(Boolean) ? `points ${event.points.join('-')}` : '',
        event.foul ? `FOUL ${inOff ? 'the cue ball in' : event.message?.foul?.kind ?? event.message?.kind ?? ''}` : '',
        event.winner === null ? '' : `FRAME WON by ${state.players[event.winner].name}`,
        over ? `the visit is over: ${event.foul ? 'a foul' : called?.safety ? `a safety${potted.length ? ' (the ball potted stays down, the turn passes all the same)' : ''}` : potted.length ? 'by the rules, though a ball went in' : 'nothing potted'}` : '',
        moved ? `moved ${moved}` : '',
    ].filter(Boolean);
}

/** The object balls that are elsewhere than before the shot; most of them (the break, a new rack): not told */
function movedBalls(before, after) {
    const moved = Object.entries(after).filter(([name, place]) => {
        if (!before[name] || name === '0' || name === 'white') {
            return false;
        }
        const [[x, y], [u, v]] = [before[name], place].map(each => each.split(',').map(Number));
        return Math.hypot(x - u, y - v) > 1.5;
    });
    return moved.length > 6 ? '' : moved.map(([name, place]) => `${name} from ${before[name]} to ${place}`).join(', ');
}

async function waitTurn() {
    if (player === undefined) {
        fail('wait-turn needs --player');
    }
    const deadline = Date.now() + Number(options.timeout ?? 600) * 1000;
    // the turn may be there already
    const { state } = await (await request('/state')).json() ?? {};
    const phase = state?.turn.phase;
    if (state && ((phase === 'aiming' || phase === 'inHand') && state.turn.player === player || phase === 'question' && (state.question.decider ?? player) === player)) {
        console.log(JSON.stringify({ ok: true, now: phase, player: state.turn.player, question: state.question }));
        return;
    }
    let since = Number(options.since ?? -1);
    if (since < 0) {
        since = (await (await request('/events?since=0')).json()).last;
    }
    while (Date.now() < deadline) {
        const wait = Math.min(60, Math.ceil((deadline - Date.now()) / 1000));
        const { events, last } = await (await request(`/events?since=${since}&wait=${wait}${client}`)).json();
        since = last;
        const event = events.find(each => (each.type === 'turn' || each.type === 'question' || each.type === 'matchOver') && concerns(each, player));
        if (event) {
            console.log(JSON.stringify({ ok: true, event }));
            return;
        }
    }
    fail('no turn within the time');
}

/**
 * The quick shots of a pool table (scripts/claudeShots.mjs, scripts/claudeRoutes.mjs): pots lists the clean pots of the
 * player (--top N, 5) with the best routes, routes only these, hit the legal hit of a ball on; with --play 1 the choice
 * (routes: the Nth) is played at once (the cue ball placed, the call, the plan said).
 */
async function quickShot(kind) {
    if (player === undefined) {
        fail(`${kind} needs --player`);
    }
    const { state } = await (await request(`/state?player=${player}`)).json() ?? {};
    if (!state?.balls) {
        fail('no game is open');
    }
    if (!state.table.pool) {
        fail(`${kind} works on a pool table (snooker: by the geometry of the skill)`);
    }
    if (state.balls.every(ball => ball.type !== 'white' || ball.potted)) {
        fail('the cue ball is not on the table');
    }
    const found = await offers(state);
    const play = options.play !== undefined && options.play !== '0';
    if (kind === 'routes') {
        const routes = found.routes.slice(0, Number(options.top ?? 8));
        console.log(JSON.stringify({ ok: true, phase: state.turn.phase, routes, choice: named(found.choice) }));
        if (play) {
            const route = routes[Number(options.play) - 1];
            if (!route) {
                fail(`there is no route ${options.play}`);
            }
            await playPot(state, route);
        }
        return;
    }
    if (kind === 'pots') {
        const pots = found.pots.slice(0, Number(options.top ?? 5));
        console.log(JSON.stringify({ ok: true, phase: state.turn.phase, pots, routes: found.routes.slice(0, 3), choice: named(found.choice), ...(found.last && !play ? { last: true, todo: LAST_BALL } : {}) }));
        // nothing likely: the first pot all the same, as asked
        const pot = found.choice ?? pots[0];
        if (play && pot) {
            await playPot(state, pot, pot.place ? bestPlaces(found.pots).length : 0);
        }
        return;
    }
    if (!found.hit) {
        fail('no legal hit straight nor off the cushions');
    }
    console.log(JSON.stringify({ ok: true, hit: found.hit }));
    if (play) {
        await shoot({ aimAt: found.hit.aim, power: found.hit.power, spin: { forward: 0, side: 0 }, showFor: 300, difficulty: 0.5 });
    }
}

switch (command) {
    case 'state':
        await json(`/state${player === undefined ? '' : `?player=${player}`}`);
        break;
    case 'shoot': {
        const [forward, side] = options.spin ? numbers(options.spin, '--spin') : [0, 0];
        await shoot({
            aimAt: point(options.aim, '--aim'),
            power: Number(options.power),
            spin: { forward, side },
            ...(options.show === undefined ? {} : { showFor: Number(options.show) }),
            ...(options.difficulty === undefined ? {} : { difficulty: Number(options.difficulty) }),
        });
        break;
    }
    case 'aim': {
        const [forward, side] = options.spin ? numbers(options.spin, '--spin') : [0, 0];
        await cmd('aim', { aimAt: point(options.aim, '--aim'), spin: { forward, side } });
        break;
    }
    case 'simulate': {
        // one shot from the options, or a list of shots as JSON (the first positional argument)
        if (rest[0]) {
            await cmd('simulate', { shots: JSON.parse(rest[0]) });
            break;
        }
        const [forward, side] = options.spin ? numbers(options.spin, '--spin') : [0, 0];
        await cmd('simulate', {
            shots: [{
                aimAt: point(options.aim, '--aim'),
                power: Number(options.power),
                spin: { forward, side },
                ...(options.from === undefined ? {} : { cueBallAt: point(options.from, '--from') }),
                ...(options.path === undefined ? {} : { path: options.path !== '0' }),
            }],
        });
        break;
    }
    case 'say':
        await cmd('say', {
            kind: rest[0],
            text: rest.slice(1).join(' '),
            ...(options.plan === undefined ? {} : { plan: JSON.parse(options.plan) }),
            ...(options.path === undefined ? {} : { cuePath: JSON.parse(options.path) }),
            ...(options.ttl === undefined ? {} : { ttl: Number(options.ttl) }),
        });
        break;
    case 'voice':
        await cmd('voice', { drop: options.drop !== undefined && options.drop !== '0' });
        break;
    case 'messages':
        await cmd('messages');
        break;
    case 'records':
        await cmd('records');
        break;
    case 'restore':
        await cmd('restoreRecord', { id: rest[0], n: Number(rest[1]) });
        break;
    case 'replay': {
        // a record kept in the browser (ID) or in a file (--file): the page opens its game and plays it again
        const replayOptions = {
            ...(options.from ? { from: Number(options.from) } : {}),
            ...(options.to ? { to: Number(options.to) } : {}),
            ...(options.commentary ? { commentary: options.commentary } : {}),
        };
        if (options.file) {
            const { readFile } = await import('node:fs/promises');
            let record;
            try {
                record = JSON.parse(await readFile(options.file, 'utf8'));
            } catch (error) {
                fail(`the file ${options.file} cannot be read as JSON: ${error.message}`);
            }
            await cmd('replay', { record, ...replayOptions });
        } else if (rest[0]) {
            await cmd('replay', { id: rest[0], ...replayOptions });
        } else {
            fail('replay needs the id of a record (see records) or --file record.json');
        }
        break;
    }
    case 'replay-pause':
    case 'replay-resume':
    case 'replay-stop':
    case 'replay-status':
        await cmd('replayControl', { action: command.slice('replay-'.length) });
        break;
    case 'setup': {
        let balls, state;
        try {
            balls = JSON.parse(rest[0] ?? '');
            state = options.state ? JSON.parse(options.state) : undefined;
        } catch {
            fail('setup needs the balls as JSON: [{"id":0,"x":30,"y":60}, ...], --state as JSON');
        }
        // --player is who plays from the position here, not who gives the command
        await json('/cmd', { method: 'POST', body: JSON.stringify({ cmd: 'setUp', args: { balls, player, ...(state ? { state } : {}) } }) });
        break;
    }
    case 'record': {
        if (!rest[0]) {
            fail('record needs the id of the record (see records)');
        }
        if (options.out) {
            // the record into a file, readable (it is long): only a line about it on the output
            const response = await request('/cmd', { method: 'POST', body: JSON.stringify({ cmd: 'record', args: { id: rest[0] }, player }) });
            const body = await response.json();
            if (!body.ok) {
                console.log(JSON.stringify(body));
                process.exit(1);
            }
            const { mkdir, writeFile } = await import('node:fs/promises');
            const { dirname } = await import('node:path');
            await mkdir(dirname(options.out), { recursive: true });
            await writeFile(options.out, `${JSON.stringify(body.record, null, 1)}\n`);
            console.log(JSON.stringify({ ok: true, out: options.out, shots: body.record.entries.filter(entry => entry.shot).length }));
        } else {
            await cmd('record', { id: rest[0] });
        }
        break;
    }
    case 'place':
        await cmd('placeCueBall', point(rest[0], 'the place'));
        break;
    case 'call':
        await cmd('call', {
            ball: options.ball === undefined ? undefined : Number(options.ball),
            number: options.number === undefined ? undefined : Number(options.number),
            pocket: options.pocket === undefined ? undefined : Number(options.pocket),
            rails: options.rails === undefined ? undefined : numbers(options.rails, '--rails'),
        });
        break;
    case 'safety':
        await cmd('callSafety');
        break;
    case 'pushout':
        await cmd('callPushOut');
        break;
    case 'extend':
        await cmd('extendShotClock');
        break;
    case 'concede':
        await cmd('concede');
        break;
    case 'choose':
        await cmd('choose', { index: Number(rest[0]) });
        break;
    case 'cmd':
        await cmd(rest[0], rest[1] ? JSON.parse(rest[1]) : undefined);
        break;
    case 'events':
        await json(`/events?since=${Number(options.since ?? 0)}&wait=${Number(options.wait ?? 0)}`);
        break;
    case 'watch':
        await watch();
        break;
    case 'commentate':
        await commentate();
        break;
    case 'describe':
        console.log([...situation(await stateNow(), await describe())].join('\n'));
        break;
    case 'wait-turn':
        await waitTurn();
        break;
    case 'pots':
    case 'routes':
    case 'hit':
        await quickShot(command);
        break;
    default:
        fail('commands: state, shoot, aim, simulate, say, voice, messages, place, call, safety, pushout, extend, concede, choose, cmd, events, watch, commentate, describe, wait-turn, pots, routes, hit (see the top of scripts/claude.mjs)');
}
