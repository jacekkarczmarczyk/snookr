#!/usr/bin/env node
// Claude at the training of the user (SNKR-233): the table open in the desktop app, or in the browser or the dev app served
// by the dev server, once the user has turned on the button of Claude there. The answers are JSON on one line. The skill:
// .claude/skills/snookr-training.
//
//   node scripts/claude-training.mjs state                         the game, the balls, the pockets
//   node scripts/claude-training.mjs place '<layout>' | --file layout.json
//                                  the layout: {"game":"8ball","table":"9","balls":[{"ball":"white","x":27,"y":63},
//                                  {"ball":15,"x":20,"y":49}]}; only balls: the same table
//   node scripts/claude-training.mjs simulate --aim 20,49 --power 13 [--spin 0.3,0]
//   node scripts/claude-training.mjs simulate '[{"aimAt":{"x":20,"y":49},"power":13,"spin":{"forward":0.3,"side":0}}, …]'
//                                  [--from 3]: from the balls as before the shot number 3 of the list shots
//   node scripts/claude-training.mjs search '{"ball":"7","pocket":"lb","kick":2}'     the best shots that do it; also through, first,
//                                  bank, kiss, also, alone, apart, near, minPower, maxPower, spin (SearchAsked in src/claude/TrainingApi.ts)
//   node scripts/claude-training.mjs shots [--last 5]              the last shots played, by the user and by Claude: the balls
//                                  before, the direction, the power, the spin, what happened
//   node scripts/claude-training.mjs shoot --aim 20,49 --power 13 [--spin 0.3,0]     on the table; waits till the balls stop
//   node scripts/claude-training.mjs draw '6>rb' 'x 20,49'         draws in the place of what was drawn; nothing: it goes out
//   node scripts/claude-training.mjs say 'words' [--refused]       shown over the table; refused: the shot asked for cannot be played
//   node scripts/claude-training.mjs wait [--minutes 60]           till the user asks for a shot with clicks on the table: the ball,
//                                  the pocket, the balls on the way
//   node scripts/claude-training.mjs restore                       the layout as before the shots
//
// The installed app is asked first, when the button is on there; --port N (or SNOOKR_PORT, 5173): the dev server alone.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

/** How often the page is asked for a shot of the user (ms); it takes Claude for gone after a few such times */
const WAIT_STEP = 1000;

function fail(error) {
    console.log(JSON.stringify({ ok: false, error }));
    process.exit(1);
}

const string = { type: 'string' };
const { values: options, positionals: [command, ...given] } = parseArgs({
    allowPositionals: true,
    options: { port: string, aim: string, power: string, spin: string, file: string, last: string, from: string, minutes: string, refused: { type: 'boolean' } },
});
const [json] = given;

/** Where the installed app listens, as it says in its folder while the button is on (src-tauri/src/training.rs); null: it does not */
async function findApp() {
    if (options.port || process.env.SNOOKR_PORT || !process.env.APPDATA) {
        return null;
    }
    try {
        const { port, token } = JSON.parse(await readFile(path.join(process.env.APPDATA, 'io.github.jacekkarczmarczyk.snookr', 'training.json'), 'utf8'));
        return Number.isInteger(port) && /^[0-9a-f]+$/.test(token) ? `http://127.0.0.1:${port}/${token}` : null;
    } catch {
        return null;
    }
}

const app = await findApp();

async function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'x-snookr-training-claude': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

const NOT_CONNECTED = 'no training is connected: the user opens a training and turns on the button of Claude under the table (in the installed app, or with pnpm dev in the browser)';

/** The answer of the page */
async function ask(cmd, args) {
    // an app that was closed leaves its file behind
    let response = app && await post(app, { cmd, args }).catch(() => null);
    if (!response?.ok) {
        response = await post(`http://localhost:${options.port ?? process.env.SNOOKR_PORT ?? 5173}/__training/cmd`, { cmd, args })
            .catch(() => null);
    }
    return !response || response.status === 503 || response.status === 504 ? { ok: false, error: NOT_CONNECTED } : response.json();
}

function tell(answer) {
    console.log(JSON.stringify(answer));
    process.exitCode = answer.ok ? 0 : 1;
}

const cmd = async (name, args) => tell(await ask(name, args));

/** Till the user asks for a shot or the time is up; the button turned off, or the page loaded again, does not end it, only its first question does */
async function wait() {
    const end = Date.now() + Number(options.minutes ?? 60) * 60000;
    for (let first = true; ; first = false) {
        const answer = await ask('asked');
        if (answer.asked || (first && !answer.ok) || Date.now() > end) {
            tell(answer);
            return;
        }
        await sleep(WAIT_STEP);
    }
}

function pair(text, name) {
    const values = String(text ?? '').split(',').map(Number);
    if (!text || values.length !== 2 || values.some(Number.isNaN)) {
        fail(`${name}: two numbers separated with a comma, e.g. 20.4,49.2`);
    }
    return values;
}

function parsed(text) {
    try {
        return JSON.parse(text);
    } catch (error) {
        return fail(`not JSON: ${error.message}`);
    }
}

function shot() {
    const [x, y] = pair(options.aim, '--aim');
    const [forward, side] = options.spin ? pair(options.spin, '--spin') : [0, 0];
    return { aimAt: { x, y }, power: Number(options.power), spin: { forward, side } };
}

switch (command) {
    case 'state':
        await cmd('getState');
        break;
    case 'place':
        await cmd('set', parsed(options.file ? await readFile(options.file, 'utf8') : json));
        break;
    case 'simulate':
        await cmd('simulate', { shots: json ? parsed(json) : [shot()], ...(options.from === undefined ? {} : { from: Number(options.from) }) });
        break;
    case 'search':
        await cmd('search', parsed(json ?? '{}'));
        break;
    case 'say':
        await cmd('say', { text: given.join(' '), refused: options.refused });
        break;
    case 'shots':
        await cmd('shots', options.last === undefined ? {} : { last: Number(options.last) });
        break;
    case 'shoot':
        await cmd('shoot', shot());
        break;
    case 'draw':
        await cmd('draw', { tags: given });
        break;
    case 'wait':
        await wait();
        break;
    case 'restore':
        await cmd('restore');
        break;
    default:
        fail('commands: state, place, simulate, search, shots, shoot, draw, say, wait, restore (see the top of scripts/claude-training.mjs)');
}
