import { nearCutError } from '../../scripts/claudeNearCut.mjs';
import { ballName, pocketName } from './commentaryDrawing';
import { pocketAim } from '../shots/pocketAim';
import { boundsOf, stepLines } from '../shots/shotLines';
import type { LineScene } from '../shots/shotLines';
import type { ApiBall, ApiClaudePlayer, ApiPocket, ApiState, XY } from '../api/types';

/*
 * What the commentator is told about the table (SNKR-158): plain geometry, no simulation, nothing of the plan of the
 * player. The balls and the pockets by the names of the tags it draws with (commentaryDrawing.ts), the places as up,right
 * from the lower left corner of the cloth.
 */

type Errors = ApiClaudePlayer['errors'];

/** How sure a pot is for the player: how many of its usual errors fit into the pocket */
const GRADES: readonly [number, string][] = [[2.5, 'SURE'], [1.3, 'makeable'], [0.7, 'HARD'], [0, 'a gamble']];

/**
 * The jaws send in a ball that touches them, so the pocket takes more than its clear room: so many radiuses of the ball
 * more, or this part of the radius of the jaw, the big round jaws of snooker by far the most (SNKR-205, from simulated
 * pots; without it nearly every pot in snooker was a gamble)
 */
const JAWS_GIVE = 0.3;
const ROUND_JAWS_GIVE = 0.25;
/** The least room for a ball to go in (radiuses of the ball) */
const LEAST_ROOM = 0.1;
/** A ball hangs at the pocket up to so many of its diameters from it: no cut is thin there */
const HANGING = 4;
/** From these angles a cut is thin, very thin, extremely thin (degrees) */
const THIN = 40;
const VERY_THIN = 60;
const EXTREMELY_THIN = 80;
/** A way is long from this part of the table on */
const LONG_WAY = 0.35;
/** A pocket with less room than so many radiuses of the ball is tight */
const TIGHT = 0.7;

/** The thinnest cut told (degrees) */
const MAX_CUT = 86;
/** The next ball is easy from so many radiuses behind it, on the line from its pocket */
const EASY_FROM = 13;
/** Where a cushion is in the way of that place, the next ones to look at: so many degrees aside; the wide ones only for a ball that hangs */
const EASY_ASIDE = [0, 15, -15, 30, -30];
const EASY_ASIDE_HANGING = [...EASY_ASIDE, 45, -45, 60, -60];
const COLOURS = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];
/** The rails by their sides, a long one by its half (shotLines.ts) */
const SIDES: readonly [rail: number, side: string][] = [[1, 'x0'], [2, 'y0'], [3, 'x1'], [5, 'y1']];
/** The foot pockets of one-pocket by the note of the player (footPockets of poolTable.ts) */
const FOOT_POCKETS = { left: 3, right: 2 };

const far = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y);
const degrees = (radians: number): number => radians * 180 / Math.PI;

/** The distance of the point from the segment a – b */
function fromSegment(point: XY, a: XY, b: XY): number {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const part = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a.x + part * dx - point.x, a.y + part * dy - point.y);
}

/** The angle at b between the way from a and the way on to c, 0: straight on (degrees) */
function turnAt(a: XY, b: XY, c: XY): number {
    const length = far(a, b) * far(b, c) || 1;
    return degrees(Math.acos(Math.max(-1, Math.min(1, ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) / length))));
}

class Table {
    readonly scene: LineScene;
    /** The object balls on the table */
    readonly balls: ApiBall[];
    readonly cue: ApiBall | null;
    readonly radius: number;

    constructor(readonly state: ApiState) {
        const cue = state.balls.findIndex(({ type, number }) => type === 'white' || number === 0);
        this.scene = { bounds: boundsOf(state.table!), pockets: state.table!.pockets, balls: state.balls.map(ball => ball.potted ? null : ball), cue };
        this.balls = state.balls.filter((ball, id) => id !== cue && !ball.potted);
        this.cue = state.balls[cue] && !state.balls[cue].potted ? state.balls[cue] : null;
        this.radius = state.balls[cue]?.radius ?? 1;
    }

    at({ x, y }: XY): string {
        const { bounds } = this.scene;
        return `${Math.round(x - bounds.x0)},${Math.round(y - bounds.y0)}`;
    }

    /** The place in numbers, for the tags, and in words, to be said (SNKR-207) */
    placed(place: XY): string {
        return `${this.at(place)} (${this.wordsOf(place)})`;
    }

    wordsOf({ x, y }: XY): string {
        const { x0, x1, y0, y1 } = this.scene.bounds;
        const [up, right] = [(x - x0) / (x1 - x0), (y - y0) / (y1 - y0)];
        const nearest = Math.min(x - x0, x1 - x, y - y0, y1 - y);
        const [row, column] = [up < 0.35 ? 'lower' : up > 0.65 ? 'upper' : '', right < 0.4 ? 'left' : right > 0.6 ? 'right' : ''];
        if (row && (right < 0.14 || right > 0.86)) {
            return `by the ${row} ${column} corner`;
        }
        if (nearest < 6 * this.radius) {
            const side = nearest === x - x0 ? 'lower' : nearest === x1 - x ? 'upper' : column;
            return `by the ${side} cushion${side === column ? '' : column ? `, ${column} half` : ', in its middle'}`;
        }
        if (!column) {
            return row ? `in the middle, on the ${row} side` : 'in the middle of the table';
        }
        return `${right < 0.2 || right > 0.8 ? `at the ${column} end` : `in the ${column} half`}${row ? `, on the ${row} side` : ''}`;
    }

    /** No ball stands in the way */
    isFree(way: readonly XY[], own: readonly ApiBall[]): boolean {
        return way.slice(1).every((to, index) => this.balls.every(ball => own.includes(ball) || fromSegment(ball, way[index], to) >= ball.radius + this.radius - 0.05));
    }

    /** Where the cue ball is when it sends the ball there */
    ghost(ball: XY, to: XY): XY {
        const length = far(ball, to) || 1;
        return { x: ball.x - (to.x - ball.x) / length * 2 * this.radius, y: ball.y - (to.y - ball.y) / length * 2 * this.radius };
    }

    way(ball: ApiBall, pocket: ApiPocket, rail?: number): XY[] | undefined {
        return stepLines({ ball: ball.id, pocket: pocket.id, ...(rail === undefined ? {} : { rails: [rail] }) }, null, this.scene)[0];
    }

    /** The balls the player may pot now; in 8-ball the own group, then the 8 */
    wanted(): ApiBall[] {
        const { turn, notes, game } = this.state;
        const legal = this.balls.filter(ball => ball.legalFirst);
        const group = this.group(turn.player);
        if (group) {
            const own = this.balls.filter(ball => groupOf(ball) === group);
            return own.length ? own : this.balls.filter(ball => ball.number === 8);
        }
        const open = game?.name === '8ball' || game?.name === 'heyball';
        return open && !notes[turn.player]?.some(note => note.kind === 'onTheEight') ? legal.filter(ball => ball.number !== 8) : legal;
    }

    group(player: number): 'low' | 'high' | null {
        const note = this.state.notes[player]?.find(each => each.kind === 'group');
        return note?.kind === 'group' ? (note.group === 'low' ? 'low' : 'high') : null;
    }

    /** What may be played after one of the wanted balls */
    next(wanted: readonly ApiBall[]): ApiBall[] {
        const { game } = this.state;
        const others = this.balls.filter(ball => !wanted.includes(ball));
        if (!this.state.table!.pool) {
            const colours = this.balls.filter(ball => ball.type !== 'red');
            const reds = this.balls.filter(ball => ball.type === 'red');
            return wanted.some(ball => ball.type === 'red') ? colours : reds.length ? reds : colours.filter(ball => !wanted.includes(ball)).sort((a, b) => COLOURS.indexOf(a.type) - COLOURS.indexOf(b.type)).slice(0, 1);
        }
        switch (game?.name) {
            case '9ball':
            case '10ball':
                return others.sort((a, b) => (a.number ?? 0) - (b.number ?? 0)).slice(0, 1);
            case '8ball':
            case 'heyball':
                return wanted.length > 1 ? [...wanted] : others.filter(ball => ball.number === 8);
            default:
                return this.balls;
        }
    }
}

function groupOf({ number }: ApiBall): 'low' | 'high' | null {
    return number === null || number === 0 || number === 8 ? null : number < 8 ? 'low' : 'high';
}

/** Where the balls are by their names (the cue ball too), to tell what a shot moved */
export function placesOf(state: ApiState): Record<string, string> {
    if (!state.table || !state.balls.length) {
        return {};
    }
    const table = new Table(state);
    return Object.fromEntries(state.balls.filter(ball => !ball.potted).map(ball => [ballName(ball), table.at(ball)]));
}

/** The balls on the table and what the player at it sees of those to play, for every player */
export function describeBalls(state: ApiState): string {
    if (!state.table || !state.balls.length) {
        return '';
    }
    const table = new Table(state);
    const { cue, balls } = table;
    const list = (those: ApiBall[]): string => those.map(ball => `${ballName(ball)}(${table.at(ball)})`).join(' ');
    const low = balls.filter(ball => groupOf(ball) === 'low');
    const high = balls.filter(ball => groupOf(ball) === 'high');
    const byGroups = state.table.pool && ['8ball', 'heyball'].includes(state.game?.name ?? '');
    return [
        cue && state.turn.phase !== 'inHand' ? `cue ${table.placed(cue)}` : 'cue ball in hand',
        byGroups ? [`low ${list(low) || 'none'}`, `high ${list(high) || 'none'}`, list(balls.filter(ball => ball.number === 8))].filter(Boolean).join('; ') : `balls ${list(balls)}`,
        cue && state.turn.phase === 'aiming' ? describeSight(table, cue) : '',
        state.table.pool || state.game?.name === 'black' ? '' : describePoints(table),
    ].filter(Boolean).join(' | ');
}

/** Snooker: the break, the points left on the table and who leads by how many (SNKR-192); the free ball not counted */
function describePoints(table: Table): string {
    const { state: { players, turn }, balls } = table;
    const reds = balls.filter(({ type }) => type === 'red').length;
    // after a red any colour is on, the dearest one the black
    const colourOn = table.wanted().filter(({ type }) => type !== 'red').length > 1;
    const left = reds * 8 + (colourOn ? 7 : 0) + balls.reduce((sum, { type }) => sum + (COLOURS.includes(type) ? COLOURS.indexOf(type) + 2 : 0), 0);
    const lead = players[0].score - players[1].score;
    return [
        ...(players[turn.player].break ? [`a break of ${players[turn.player].break} so far`] : []),
        `${left} points left on the table${reds ? ` with ${reds} red${reds > 1 ? 's' : ''}` : ', the colours only'}`,
        lead ? `${players[lead > 0 ? 0 : 1].name} leads by ${Math.abs(lead)}` : 'the scores level',
    ].join(', ');
}

/** What the next player sees of the balls to hit (SNKR-112: a safety is told from the table) */
function describeSight(table: Table, cue: ApiBall): string {
    const on = table.wanted();
    if (!on.length) {
        return '';
    }
    const seen = on.filter(ball => table.isFree([cue, ball], [ball]));
    const { bounds } = table.scene;
    const nearest = Math.min(...on.map(ball => far(ball, cue))) / (bounds.y1 - bounds.y0);
    const names = (those: ApiBall[]): string => those.map(ballName).join(' ');
    return `${seen.length === on.length ? `to hit ${names(on)}, all in sight` : seen.length ? `in sight ${names(seen)}, hidden ${names(on.filter(ball => !seen.includes(ball)))}` : `SNOOKERED on ${names(on)}`}, the nearest ${nearest < 0.2 ? 'close' : nearest < 0.5 ? 'half a table away' : 'far away'}`;
}

/**
 * What the player of Claude at the table may play, graded for its hand and eye; nothing in the turn of a human (it would
 * be a hint) and in the opening break.
 */
export function describeOptions(state: ApiState): string[] {
    const { player, phase } = state.turn;
    const errors = state.players[player]?.claude?.errors;
    if (!state.table || !errors || !['aiming', 'inHand'].includes(phase)) {
        return [];
    }
    if (state.notes[player]?.some(note => note.kind === 'break')) {
        return ['the opening break'];
    }
    const table = new Table(state);
    const wanted = table.wanted();
    const cue = phase === 'aiming' ? table.cue : null;
    const pots = cue ? potsOf(table, wanted, cue, errors) : [];
    const banks = cue ? banksOf(table, wanted, cue, errors) : [];
    const combos = cue ? combosOf(table, wanted, cue, errors) : [];
    const list = (name: string, those: readonly string[]): string[] => those.length ? [`${name}: ${those.join('; ')}`] : [];
    const coloursNext = !state.table.pool && cue !== null && wanted.some(({ type }) => type === 'red');
    const easy = easyFrom(table, coloursNext ? [] : cue ? table.next(wanted) : wanted);
    return [
        ...pots.slice(0, 5).map(({ line }) => `pot ${line}`),
        ...(cue && !pots.length ? ['no straight pot found'] : []),
        ...list('banks', banks.slice(0, 3).map(({ line }) => line)),
        ...list('combinations', combos.slice(0, 3).map(({ line }) => line)),
        ...(cue && !pots.length ? list('off a cushion it hits', kicksOf(table, wanted, cue, errors)) : []),
        // in snooker the pack is full of blocked ways, and the colours stand on their spots shot after shot: only noise there
        ...list('blocked', state.table.pool || wanted.length < 4 ? blockedOf(table, wanted) : []),
        ...list(cue ? 'the next one is easy with the cue ball at' : 'easy with the cue ball at', easy),
        ...hiding(),
    ];

    function hiding(): string[] {
        const rivals = rivalsOf(table, wanted);
        // with a sure pot nobody thinks of a safety, nor with the cue ball in hand and an easy ball; in 8-ball the places are few and tell where not to be too
        if (!rivals || !table.group(player) && (cue ? pots[0]?.ratio >= GRADES[0][0] : easy.length > 0)) {
            return [];
        }
        return list(`hidden from ${rivals.name} (for a safety)`, hidingPlaces(table, rivals.balls));
    }
}

interface Option {
    line: string;
    ratio: number;
}

/**
 * How many usual errors of the player fit into the pocket. The error of the hand grows with the way of the cue ball and
 * the cut, for a weak player still more with the cut (it spoils the power too); off a cushion the eye errs as well, and at a
 * cut with the cue ball very near (SNKR-146).
 */
export function ratioOf({ room, ballWay, cueWay, cut, radius, cushion = false }: { room: number; ballWay: number; cueWay: number; cut: number; radius: number; cushion?: boolean }, errors: Errors): number {
    const hand = Math.max(0.02, 1.2 * errors.aim + 0.65 * errors.power) * (1 + 3 * errors.power * (cut / 45) ** 2);
    const ball = hand * Math.max(cueWay, 2) / (2 * radius * Math.max(0.05, Math.cos(cut * Math.PI / 180)));
    const angle = cut * Math.PI / 180;
    const near = nearCutError(Math.hypot(cueWay + 2 * radius * Math.cos(angle), 2 * radius * Math.sin(angle)) / (2 * radius) - 1, Math.sin(angle));
    return degrees(Math.atan(room / Math.max(ballWay, 1))) / Math.hypot(ball, cushion ? errors.eye : 0, errors.eye * near);
}

function gradeOf(ratio: number): string {
    return GRADES.find(([least]) => ratio >= least)![1];
}

const bestFirst = (options: Option[]): Option[] => options.sort((a, b) => b.ratio - a.ratio);

/** The room the ball has at the jaws of the pocket when it comes from there (radiuses of the ball) */
function roomOf(ball: ApiBall, from: XY, { mouth, radius }: ApiPocket): number {
    const room = mouth
        ? pocketAim(from, mouth, ball.radius).clearance + Math.max(JAWS_GIVE * ball.radius, ROUND_JAWS_GIVE * mouth.radius)
        : radius - ball.radius;
    return room / ball.radius;
}

/** Bank pool counts only banks, one-pocket only the pocket of the player */
function pocketsOf({ state }: Table): ApiPocket[] {
    const note = state.notes[state.turn.player]?.find(each => each.kind === 'pocket');
    return state.table!.pockets.filter(({ id }) => note?.kind !== 'pocket' || id === FOOT_POCKETS[note.side]);
}

function potsOf(table: Table, wanted: readonly ApiBall[], cue: ApiBall, errors: Errors): Option[] {
    if (table.state.game?.name === 'bank') {
        return [];
    }
    return bestFirst(wanted.flatMap(ball => pocketsOf(table).flatMap(pocket => {
        const way = table.way(ball, pocket);
        const room = roomOf(ball, ball, pocket);
        if (!way || room < LEAST_ROOM || !table.isFree(way, [ball])) {
            return [];
        }
        const ghost = table.ghost(ball, way[1]);
        const cut = turnAt(cue, ghost, ball);
        if (cut > MAX_CUT || !table.isFree([cue, ghost], [ball])) {
            return [];
        }
        const [ballWay, cueWay] = [far(ball, way[1]), far(cue, ghost)];
        const ratio = ratioOf({ room: room * ball.radius, ballWay, cueWay, cut, radius: ball.radius }, errors);
        return [{ ratio, line: `${ballName(ball)}>${pocketName(pocket)} ${gradeOf(ratio)} (${potWords(table, ball, { room, ballWay, cueWay, cut }, ratio)}); the cue ball by itself ${goesOn(table, cue, ghost, ball, cut)}` }];
    })));
}

/**
 * What the pot is like, and what makes it hard when it is not a sure one (SNKR-205): without the reason the commentator
 * called every hard pot a hard cut. No degrees and no distances: it read them aloud.
 */
function potWords(table: Table, ball: ApiBall, { room, ballWay, cueWay, cut }: { room: number; ballWay: number; cueWay: number; cut: number }, ratio: number): string {
    const { bounds } = table.scene;
    const { radius } = ball;
    const length = bounds.y1 - bounds.y0;
    const hangs = ballWay < HANGING * 2 * radius;
    const thin = cut >= THIN && !hangs;
    const angle = cut < 8 ? 'straight' : cut < 20 ? 'almost straight' : !thin ? 'at an angle' : cut < VERY_THIN ? 'a thin cut' : cut < EXTREMELY_THIN ? 'a very thin cut' : 'an extremely thin cut';
    // the reds have no names to say, only places
    const words = [...(ball.type === 'red' ? [`the red ${table.wordsOf(ball)}`] : []), angle, ...(hangs ? ['the ball hangs at the pocket'] : [])];
    if (ratio >= GRADES[0][0]) {
        return words.join(', ');
    }
    const reasons = [
        ...(thin ? ['the cut'] : []),
        ...(cueWay > LONG_WAY * length ? ['the cue ball is far from it'] : []),
        ...(ballWay > LONG_WAY * length ? ['the pocket is far'] : []),
        ...(!hangs && room < TIGHT ? ['the pocket is tight from there'] : []),
    ];
    return `${words.join(', ')}; hard in it: ${reasons.join(', ') || (hangs ? 'only the hand of this player' : 'the way is not short for this player')}`;
}

/** Where the cue ball goes on after the pot: rolling about 30° off its way, stunned square to the way of the ball */
function goesOn(table: Table, cue: XY, ghost: XY, ball: XY, cut: number): string {
    const { bounds } = table.scene;
    const { radius } = table;
    const before = Math.atan2(ghost.y - cue.y, ghost.x - cue.x);
    const side = Math.sign(Math.sin(before - Math.atan2(ball.y - ghost.y, ball.x - ghost.x))) || 1;
    const on = (turn: number): string => {
        const by = before + side * turn * Math.PI / 180;
        const d = { x: Math.cos(by), y: Math.sin(by) };
        const toX = Math.max(0, d.x > 0 ? (bounds.x1 - radius - ghost.x) / d.x : (bounds.x0 + radius - ghost.x) / d.x);
        const toY = Math.max(0, d.y > 0 ? (bounds.y1 - radius - ghost.y) / d.y : (bounds.y0 + radius - ghost.y) / d.y);
        const way = Math.min(toX, toY);
        return table.placed({ x: ghost.x + d.x * way, y: ghost.y + d.y * way });
    };
    const rolling = cut < 15 ? 2 * cut : cut < 30 ? 30 + (cut - 15) / 3 : cut < 45 ? 35 - (cut - 30) / 3 : Math.max(8, 30 - (cut - 45) * 0.6);
    return cut < 8 ? 'follows the ball or stops' : `rolls towards ${on(rolling)}, stunned towards ${on(90 - cut)}`;
}

function banksOf(table: Table, wanted: readonly ApiBall[], cue: ApiBall, errors: Errors): Option[] {
    return bestFirst(wanted.flatMap(ball => pocketsOf(table).flatMap(pocket => SIDES.flatMap(([rail, side]) => {
        const way = table.way(ball, pocket, rail);
        if (way?.length !== 3 || !table.isFree(way, [ball])) {
            return [];
        }
        const room = roomOf(ball, way[1], pocket);
        const ghost = table.ghost(ball, way[1]);
        const cut = turnAt(cue, ghost, ball);
        if (room < LEAST_ROOM || cut > 50 || !table.isFree([cue, ghost], [ball])) {
            return [];
        }
        const ratio = ratioOf({ room: room * ball.radius, ballWay: far(ball, way[1]) + far(way[1], way[2]), cueWay: far(cue, ghost), cut, radius: ball.radius, cushion: true }, errors);
        return [{ ratio, line: `${ballName(ball)}>${pocketName(pocket)}/${side} ${gradeOf(ratio)}` }];
    }))));
}

/** The ball sent into another near one that goes to a pocket */
function combosOf(table: Table, wanted: readonly ApiBall[], cue: ApiBall, errors: Errors): Option[] {
    const { game } = table.state;
    if (game?.name === 'bank') {
        return [];
    }
    // rotation: the ball on first, any ball in; else a ball of the own ones into another
    const targets = game?.name === '9ball' || game?.name === '10ball' ? table.balls : wanted;
    return bestFirst(wanted.flatMap(via => targets.filter(ball => ball !== via && far(via, ball) < 25).flatMap(ball => pocketsOf(table).flatMap(pocket => {
        const [first, second] = stepLines({ ball: ball.id, pocket: pocket.id, kind: 'combo', via: [via.id] }, cue, table.scene);
        const room = roomOf(ball, ball, pocket);
        if (!first || !second || room < LEAST_ROOM || !table.isFree(second, [ball]) || !table.isFree(first, [ball, via])) {
            return [];
        }
        const turn = turnAt(via, first[1], ball);
        const ghost = table.ghost(via, first[1]);
        const cut = turnAt(cue, ghost, via);
        if (turn > 35 || cut > 50 || !table.isFree([cue, ghost], [via])) {
            return [];
        }
        // the error of the first ball grows once more on its way to the other one
        const grown = Math.max(1, far(via, first[1]) / (2 * ball.radius * Math.cos(turn * Math.PI / 180)));
        const ratio = ratioOf({ room: room * ball.radius, ballWay: far(ball, second[1]), cueWay: far(cue, ghost) * grown, cut, radius: ball.radius }, errors);
        return ratio < 0.4 ? [] : [{ ratio, line: `${ballName(via)}+${ballName(ball)}>${pocketName(pocket)} ${gradeOf(ratio)}` }];
    }))));
}

type Side = 'x0' | 'x1' | 'y0' | 'y1';
const ALL_SIDES: readonly Side[] = ['x0', 'x1', 'y0', 'y1'];

/** The way of the cue ball to the ball off the sides in their order, as in a mirror; null: there is none */
function kickWay(table: Table, from: XY, to: XY, sides: readonly Side[]): XY[] | null {
    const { bounds } = table.scene;
    if (!sides.length) {
        return [from, to];
    }
    const [side, ...rest] = sides;
    const axis = side[0] as 'x' | 'y';
    const line = bounds[side] + (side[1] === '0' ? table.radius : -table.radius);
    // the ball as seen in the mirrors of the sides, the last one first
    const seen = [...sides].reverse().reduce<XY>((point, each) => {
        const [its, at] = [each[0] as 'x' | 'y', bounds[each] + (each[1] === '0' ? table.radius : -table.radius)];
        return { ...point, [its]: 2 * at - point[its] };
    }, to);
    const part = (line - from[axis]) / (seen[axis] - from[axis] || Infinity);
    const hit = { x: from.x + (seen.x - from.x) * part, y: from.y + (seen.y - from.y) * part };
    const other = axis === 'x' ? 'y' : 'x';
    const onCushion = part > 0 && part < 1 && hit[other] > bounds[`${other}0`] + table.radius && hit[other] < bounds[`${other}1`] - table.radius;
    const on = onCushion ? kickWay(table, hit, to, rest) : null;
    return on && [from, ...on];
}

/**
 * The balls not in sight the cue ball comes to off one cushion or, when there is none, off two: how many usual errors of
 * the player hit the ball (SNKR-176)
 */
function kicksOf(table: Table, wanted: readonly ApiBall[], cue: ApiBall, errors: Errors): string[] {
    return bestFirst(wanted.filter(ball => !table.isFree([cue, ball], [ball])).flatMap(ball => {
        const off = (routes: readonly Side[][]): Option[] => routes.flatMap(sides => {
            const way = kickWay(table, cue, ball, sides);
            if (!way || !table.isFree(way, [ball])) {
                return [];
            }
            const length = way.slice(1).reduce((sum, point, index) => sum + far(way[index], point), 0);
            const hand = Math.max(0.02, 1.2 * errors.aim + 0.65 * errors.power);
            const ratio = degrees(Math.atan(2 * ball.radius / length)) / Math.hypot(hand, errors.eye * sides.length);
            return [{ ratio, line: `${ballName(ball)} off ${sides.join(' then ')} ${gradeOf(ratio)}` }];
        });
        const one = off(ALL_SIDES.map(side => [side]));
        return one.length ? one : off(ALL_SIDES.flatMap(first => ALL_SIDES.filter(second => second !== first).map(second => [first, second])));
    })).slice(0, 4).map(({ line }) => line);
}

/** The near pockets a ball cannot go to, and the balls that stand there */
function blockedOf(table: Table, wanted: readonly ApiBall[]): string[] {
    const { bounds } = table.scene;
    return wanted.flatMap(ball => pocketsOf(table).flatMap(pocket => {
        const way = table.way(ball, pocket);
        if (!way || roomOf(ball, ball, pocket) < LEAST_ROOM || far(ball, way[1]) > (bounds.y1 - bounds.y0) / 2) {
            return [];
        }
        const by = table.balls.filter(other => other !== ball && !table.isFree(way, table.balls.filter(each => each !== other)));
        return by.length && by.length < 4 ? [`${ballName(ball)}>${pocketName(pocket)} by ${by.map(ballName).join(' ')}`] : [];
    })).slice(0, 6);
}

/** From where each of the balls is easy: on the line from its pocket, or a little aside when a cushion is there */
function easyFrom(table: Table, those: readonly ApiBall[]): string[] {
    const { bounds } = table.scene;
    return those.flatMap(ball => pocketsOf(table).flatMap(pocket => {
        const way = table.way(ball, pocket);
        if (!way) {
            return [];
        }
        const hangs = far(ball, way[1]) < HANGING * 2 * ball.radius;
        if (roomOf(ball, ball, pocket) < (hangs ? LEAST_ROOM : TIGHT) || !table.isFree(way, [ball])) {
            return [];
        }
        const back = Math.atan2(ball.y - way[1].y, ball.x - way[1].x);
        const from = EASY_FROM * ball.radius;
        const place = (hangs ? EASY_ASIDE_HANGING : EASY_ASIDE)
            .map(aside => back + aside * Math.PI / 180)
            .map(turned => ({ x: ball.x + Math.cos(turned) * from, y: ball.y + Math.sin(turned) * from }))
            .find(({ x, y }) => x > bounds.x0 + 2 && x < bounds.x1 - 2 && y > bounds.y0 + 2 && y < bounds.y1 - 2);
        return place && table.isFree([place, table.ghost(ball, way[1])], [ball])
            ? [`${table.placed(place)} for ${ballName(ball)}>${pocketName(pocket)}${hangs ? ' (it hangs at the pocket)' : ''}`]
            : [];
    })).slice(0, 9);
}

/**
 * The balls the rival would have to hit after a safety (SNKR-176): its group in 8-ball, the lowest ball in rotation (it
 * moves when it is hit, so as it stands), in snooker the reds, then the lowest colour. null: any ball, nothing hides
 */
function rivalsOf(table: Table, wanted: readonly ApiBall[]): { name: string; balls: ApiBall[] } | null {
    const { state: { game, turn }, balls } = table;
    const group = table.group(turn.player);
    if (group) {
        const theirs = balls.filter(ball => groupOf(ball) !== null && groupOf(ball) !== group);
        return { name: 'the rival', balls: theirs.length ? theirs : balls.filter(ball => ball.number === 8 && !wanted.includes(ball)) };
    }
    if (game?.name === '9ball' || game?.name === '10ball') {
        return wanted.length === 1 ? { name: `the ${ballName(wanted[0])} as it stands`, balls: [...wanted] } : null;
    }
    if (table.state.table!.pool) {
        return null;
    }
    const reds = balls.filter(({ type }) => type === 'red');
    const lowest = COLOURS.map(colour => balls.find(({ type }) => type === colour)).find(Boolean);
    return reds.length ? { name: reds.length > 1 ? 'the reds' : 'the last red', balls: reds } : lowest ? { name: `the ${lowest.type}`, balls: [lowest] } : null;
}

/** Where the cue ball would see none of the balls as they stand */
function hidingPlaces(table: Table, rivals: readonly ApiBall[]): string[] {
    const { bounds } = table.scene;
    const step = 2 * table.radius;
    const hidden = (place: XY): boolean => place.x > bounds.x0 + table.radius && place.x < bounds.x1 - table.radius && place.y > bounds.y0 + table.radius && place.y < bounds.y1 - table.radius
        && table.balls.every(ball => far(ball, place) > ball.radius + table.radius) && rivals.every(ball => !table.isFree([place, ball], [ball]));
    const cells: { place: XY; size: number }[] = [];
    for (let x = bounds.x0 + step; rivals.length && x < bounds.x1 - 1; x += step) {
        for (let y = bounds.y0 + step; y < bounds.y1 - 1; y += step) {
            if (hidden({ x, y })) {
                const round = [-step, 0, step].flatMap(dx => [-step, 0, step].map(dy => hidden({ x: x + dx, y: y + dy })));
                cells.push({ place: { x, y }, size: round.filter(Boolean).length });
            }
        }
    }
    // a place with some room round it, a few of them apart
    const best: XY[] = [];
    cells.sort((a, b) => b.size - a.size).forEach(({ place, size }) => {
        if (size >= 4 && best.length < 3 && best.every(other => far(other, place) > 15 * table.radius)) {
            best.push(place);
        }
    });
    return best.map(place => table.placed(place));
}
