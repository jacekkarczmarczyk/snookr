import { describe, expect, it } from 'vitest';
import type { BoardNote } from '../rules';
import { CLAUDE_LEVELS } from '../players/levels';
import type { ClaudeLevelId } from '../players/levels';
import { describeBalls, describeOptions, placesOf } from './tableFacts';
import type { ApiPocket, ApiState, XY } from '../api/types';
import { TableBoundaryPoint } from '../physics/TableBoundaryPoint';
import { TablePot } from '../physics/TablePot';
import { serializeTable } from '../shots/thoughtWays';
import { Game } from '../table/Game';
import { createPoolTable } from '../table/poolTable';
import type { PoolTableSize } from '../table/poolTable';

const mouth = (x1: number, y1: number, x2: number, y2: number) => ({ from: { x: x1, y: y1 }, to: { x: x2, y: y2 }, radius: 0.5 });
const pockets: ApiPocket[] = [
    { id: 0, x: 51, y: 50, radius: 3, along: 'middle', across: 'top', mouth: mouth(50, 47, 50, 53) },
    { id: 1, x: -1, y: 50, radius: 3, along: 'middle', across: 'bottom', mouth: mouth(0, 47, 0, 53) },
    { id: 2, x: 51, y: -1, radius: 3, along: 'left', across: 'top', mouth: mouth(46, 0, 50, 4) },
    { id: 3, x: -1, y: -1, radius: 3, along: 'left', across: 'bottom', mouth: mouth(0, 4, 4, 0) },
    { id: 4, x: 51, y: 101, radius: 3, along: 'right', across: 'top', mouth: mouth(46, 100, 50, 96) },
    { id: 5, x: -1, y: 101, radius: 3, along: 'right', across: 'bottom', mouth: mouth(0, 96, 4, 100) },
];

/** 8-ball on a table 50 × 100: the player at the table is of the level (null: a human) with the group given; [number, x, y] */
function state(balls: [number, number, number][], level: ClaudeLevelId | null, group: 'low' | 'high' | null = 'low'): ApiState {
    const { aimSigma, powerSigma, eyeSigma } = CLAUDE_LEVELS[level ?? 'pro'];
    const player = (claude: boolean) => ({ name: 'A', claude: claude ? { errors: { aim: aimSigma, power: powerSigma, eye: eyeSigma } } : null });
    const notes: BoardNote[] = group ? [{ kind: 'group', group, left: 1 } as unknown as BoardNote] : [];
    return {
        game: { name: '8ball' },
        players: [player(level !== null), player(false)],
        turn: { player: 0, phase: 'aiming' },
        notes: [notes, []],
        table: { pool: { x0: 0, x1: 50, y0: 0, y1: 100 }, pockets },
        balls: balls.map(([number, x, y], id) => ({ id, number, type: number === 0 ? 'white' : 'pool', x, y, radius: 1, potted: false, legalFirst: number > 0 && number < 8 })),
    } as unknown as ApiState;
}

/** 9-ball on a real pool table, a club player at it: the cue ball and the balls as [number, x, y]; the lowest one is on */
function poolState(size: PoolTableSize): (cue: XY, balls: [number, number, number][]) => ApiState {
    const { width, length, boundaryPoints, pots, layout } = createPoolTable(size);
    const game = new Game();
    game.setTableSize(width, length);
    game.setTableBoundaryPoints(boundaryPoints.map(({ position, d }) => new TableBoundaryPoint(position.x, position.y, d)));
    game.setTablePots(pots.map(({ center, radius }) => new TablePot(center.x, center.y, radius)));
    game.getTable().setPoolLayout(layout);
    const table = serializeTable(game);
    return (cue, balls) => ({
        ...state([[0, cue.x, cue.y], ...balls], 'club', null),
        game: { name: '9ball' },
        table,
        balls: [[0, cue.x, cue.y], ...balls].map(([number, x, y], id) => ({
            id, number, type: number === 0 ? 'white' : 'pool', x, y, radius: number === 0 ? layout.cueBallRadius : layout.objectBallRadius, potted: false,
            legalFirst: number === Math.min(...balls.map(([each]) => each)),
        })),
    } as unknown as ApiState);
}

/** The cue ball straight behind the 3on its way to the lower left pocket, the 11 out of the way */
const STRAIGHT: [number, number, number][] = [[0, 30, 30], [3, 15, 15], [11, 10, 80]];

describe('the table told to the commentator (SNKR-158)', () => {
    it('names the balls as in the tags, with their places up,right', () => {
        expect(placesOf(state(STRAIGHT, 'pro'))).toEqual({ 0: '30,30', 3: '15,15', 11: '10,80' });
        expect(describeBalls(state(STRAIGHT, 'pro'))).toBe('cue 30,30 (in the left half) | low 3(15,15); high 11(10,80) | to hit 3, all in sight, the nearest half a table away');
    });

    it('tells the places in words too, to be said (SNKR-207)', () => {
        const cueAt = (x: number, y: number) => /^cue [^(]*\(([^)]*)\)/.exec(describeBalls(state([[0, x, y], [3, 15, 15]], 'pro')))![1];
        expect([[25, 50], [2, 50], [2, 80], [48, 25], [25, 3], [4, 95], [45, 5], [40, 48], [25, 85], [10, 72]].map(([x, y]) => cueAt(x, y))).toEqual([
            'in the middle of the table', 'by the lower cushion, in its middle', 'by the lower cushion, right half', 'by the upper cushion, left half', 'by the left cushion',
            'by the lower right corner', 'by the upper left corner', 'in the middle, on the upper side', 'at the right end', 'in the right half, on the lower side',
        ]);
        expect(describeOptions(state([...STRAIGHT, [4, 25, 80]], 'pro')).join('\n')).toMatch(/easy with the cue ball at: \d+,\d+ \([a-z, ]+\) for \d>[lmr][tb]/);
    });

    it('tells the pots by how hard they are for the player', () => {
        expect(describeOptions(state(STRAIGHT, 'pro'))[0]).toMatch(/^pot 3>lb SURE \(straight\); the cue ball by itself/);
        // a thin long cut: harder for the weaker one
        const thin: [number, number, number][] = [[0, 14, 60], [3, 15, 15], [11, 10, 90]];
        const grade = (level: ClaudeLevelId) => ['SURE', 'makeable', 'HARD', 'a gamble'].findIndex(each => describeOptions(state(thin, level))[0].includes(each));
        expect(grade('amateur')).toBeGreaterThan(grade('master'));
    });

    it('tells how thin a cut is, only from 40 degrees on', () => {
        // the 3 straight across to the lower side pocket, the cue ball round it
        const cut = (angle: number) => {
            const [by, away] = [angle * Math.PI / 180, 12];
            const ball = { x: 25, y: 50 };
            const pot = describeOptions(state([[0, ball.x + 2 + away * Math.cos(by), ball.y + away * Math.sin(by)], [3, ball.x, ball.y], [11, 5, 95]], 'pro')).find(line => line.startsWith('pot 3>mb'));
            return /\(([^;)]*)/.exec(pot!)![1];
        };
        expect([5, 15, 35, 45, 65, 82].map(cut)).toEqual(['straight', 'almost straight', 'at an angle', 'a thin cut', 'a very thin cut', 'an extremely thin cut']);
    });

    it('tells what makes a pot hard: not a cut where there is none (SNKR-205; the match 20261225-113812, 7 ft, club level)', () => {
        const table = poolState('7');
        /** The cue ball, the ball played, the others: as before the shots of the record */
        const line = (pot: string, cue: XY, ...balls: [number, number, number][]): string =>
            describeOptions(table(cue, balls)).find(each => each.startsWith(`pot ${pot} `))!.split(';').slice(0, 2).join(';');
        const [seven, eight, nine]: [number, number, number][] = [[7, 8.95, 16.42], [8, 6.22, 23.05], [9, 27.61, 19.8]];
        const six: [number, number, number] = [6, 11.58, 78.34];
        // 14
        expect(line('5>rb', { x: 35.65, y: 61.26 }, [5, 5.39, 75.13], six, seven, eight, nine)).toBe('pot 5>rb makeable (at an angle, the ball hangs at the pocket; hard in it: the cue ball is far from it)');
        // 15
        expect(line('6>rb', { x: 28.5, y: 69.96 }, six, seven, eight, nine)).toContain('pot 6>rb SURE (at an angle, the ball hangs at the pocket)');
        // 18
        expect(line('7>lb', { x: 7.25, y: 64.49 }, seven, eight, nine)).toBe('pot 7>lb makeable (at an angle; hard in it: the cue ball is far from it)');
        // 21
        expect(line('8>rb', { x: 8.95, y: 28.59 }, [8, 10.01, 49.71], nine)).toBe('pot 8>rb makeable (almost straight; hard in it: the pocket is far)');
        // 22
        expect(line('9>lt', { x: 16.7, y: 56.75 }, nine)).toBe('pot 9>lt makeable (at an angle; hard in it: the cue ball is far from it)');
    });

    it('tells with the cue ball in hand from where a ball is easy, also one that hangs by the cushion, and then no hiding (the same match, 7)', () => {
        const inHand = (two: [number, number, number], ...balls: [number, number, number][]): string[] => {
            const base = poolState('7')({ x: 20, y: 50 }, [two, ...balls]);
            return describeOptions({ ...base, turn: { ...base.turn, phase: 'inHand' } });
        };
        const others: [number, number, number][] = [[4, 39.76, 16.2], [5, 27.12, 44.85], [6, 11.21, 74.56], [7, 8.95, 16.42], [8, 6.22, 23.05], [9, 27.61, 19.8]];
        const hanging = inHand([2, 5.07, 77.03], ...others);
        expect(hanging.join('\n')).toMatch(/easy with the cue ball at: \d+,\d+ \([^)]*\) for 2>rb \(it hangs at the pocket\)/);
        expect(hanging.join('\n')).not.toMatch(/hidden from/);
        // no pocket is free: a safety
        const shut = inHand([2, 24, 45], [3, 26.3, 45], [4, 21.7, 45], [5, 24, 47.3], [6, 24, 42.7], [7, 26, 47.6], [8, 22, 42.4], [9, 26, 42.4], [10, 22, 47.6]);
        expect(shut.join('\n')).not.toMatch(/easy with the cue ball at/);
        expect(shut.join('\n')).toMatch(/hidden from the 2/);
    });

    it('tells a blocked ball and one that is not in sight', () => {
        const blocked = state([[0, 30, 30], [3, 15, 15], [11, 22, 22], [8, 40, 90]], 'pro');
        expect(describeBalls(blocked)).toContain('SNOOKERED on 3');
        expect(describeOptions(blocked)).toContain('no straight pot found');
        const covered = state([[0, 30, 30], [3, 15, 15], [11, 9, 9], [8, 40, 90]], 'pro');
        expect(describeOptions(covered).join('\n')).toContain('blocked: 3>lb by 11');
    });

    it('tells where the cue ball is hidden from the rival', () => {
        const options = describeOptions(state([[0, 30, 30], [3, 15, 15], [4, 20, 90], [11, 3, 97]], 'pro'));
        expect(options.join('\n')).toMatch(/hidden from the rival \(for a safety\): \d+,\d+/);
    });

    it('tells the hiding places in rotation games and in snooker too (SNKR-176)', () => {
        const hidden = (options: string[]) => options.find(line => line.startsWith('hidden from'));
        const game = (name: string, balls: [number, number, number][]): ApiState => {
            const base = state(balls, 'club', null);
            const lowest = Math.min(...balls.slice(1).map(([number]) => number));
            return { ...base, game: { name } as ApiState['game'], balls: base.balls.map(ball => ({ ...ball, legalFirst: ball.number === lowest })) };
        };
        // the 2 on, the 9 covers it from the right end
        const nine: [number, number, number][] = [[0, 45, 60], [2, 25, 4], [9, 25, 9]];
        expect(hidden(describeOptions(game('9ball', nine)))).toMatch(/^hidden from the 2 as it stands \(for a safety\): \d+,\d+ \(/);
        // any ball may be hit there
        expect(hidden(describeOptions(game('straight', nine)))).toBeUndefined();

        const snooker = (balls: [string, number, number][], on: string): ApiState => {
            const base = state([], 'club', null);
            return {
                ...base, game: { name: 'regular' } as ApiState['game'],
                table: { ...base.table!, pool: null, width: 50, length: 100, cushions: [[0, 0, 0, 100], [50, 0, 50, 100], [0, 0, 50, 0], [0, 100, 50, 100]].map(([x1, y1, x2, y2]) => ({ kind: 'line' as const, from: { x: x1, y: y1 }, to: { x: x2, y: y2 } })) },
                balls: balls.map(([type, x, y], id) => ({ id, number: null, type, x, y, radius: 1, potted: false, legalFirst: type === on })),
            };
        };
        // the break, what is left and who leads (SNKR-192)
        const points = (balls: [string, number, number][], on: string | null, score = [13, 5], run = 0) => {
            const base = snooker(balls, on ?? '');
            const told = describeBalls({
                ...base, balls: base.balls.map(ball => on === null ? { ...ball, legalFirst: !['white', 'red'].includes(ball.type) } : ball),
                players: base.players.map((player, index) => ({ ...player, name: ['Ann', 'Bob'][index], score: score[index], break: index === base.turn.player ? run : 0 })),
            });
            return told.split(' | ').at(-1);
        };
        const colours: [string, number, number][] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'].map((type, index) => [type, 10 + index * 5, 90 - index * 14]);
        const two: [string, number, number][] = [['white', 45, 60], ['red', 25, 4], ['red', 40, 9], ...colours];
        expect(points(two, 'red')).toBe('43 points left on the table with 2 reds, Ann leads by 8');
        expect(points(two, null, [5, 5], 8)).toBe('a break of 8 so far, 50 points left on the table with 2 reds, the scores level');
        expect(points([['white', 45, 60], ...colours.slice(3)], 'blue', [5, 30])).toBe('18 points left on the table, the colours only, Bob leads by 25');
        // the reds by their places; no colours on their spots shot after shot
        const reds = describeOptions(snooker(two, 'red'));
        expect(reds.join()).toMatch(/pot r\d>\w\w \w+ ?\w* \(the red (by|in|at) the /);
        expect(reds.join()).not.toMatch(/the next one is easy/);

        const covered: [string, number, number][] = [['white', 45, 60], ['red', 25, 4], ['brown', 25, 9]];
        expect(hidden(describeOptions(snooker(covered, 'red')))).toMatch(/^hidden from the last red \(for a safety\): \d+,\d+ \(/);
        // the colours: the lowest of them
        expect(hidden(describeOptions(snooker([['white', 45, 60], ['black', 25, 4], ['pink', 25, 9]], 'pink')))).toBeUndefined();
        expect(hidden(describeOptions(snooker([['white', 45, 60], ['pink', 25, 4], ['black', 25, 9]], 'pink')))).toContain('hidden from the pink');
    });

    it('tells how hard a kick is, off two cushions when one does not do (SNKR-176)', () => {
        const kick = (balls: [number, number, number][], level: ClaudeLevelId = 'pro') => describeOptions(state(balls, level)).find(line => line.startsWith('off a cushion it hits'));
        const blocked: [number, number, number][] = [[0, 30, 30], [3, 15, 15], [11, 22, 22]];
        expect(kick(blocked)).toMatch(/^off a cushion it hits: 3 off [xy][01] (SURE|makeable|HARD|a gamble)/);
        const grade = (level: ClaudeLevelId) => ['SURE', 'makeable', 'HARD', 'a gamble'].findIndex(each => kick(blocked, level)!.includes(each));
        expect(grade('amateur')).toBeGreaterThan(grade('master'));
        // every way off one cushion closed: a ball in the middle of each
        const closed: [number, number, number][] = [[0, 25, 30], [3, 25, 70], [11, 25, 50], [12, 1.5, 50], [13, 48.5, 50], [14, 25, 20], [15, 25, 80]];
        expect(kick(closed)).toMatch(/3 off [xy][01] then [xy][01] /);
    });

    it('tells no options in the turn of a human: they would be a hint', () => {
        expect(describeOptions(state(STRAIGHT, null))).toEqual([]);
    });
});
