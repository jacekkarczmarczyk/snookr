import { describe, expect, it } from 'vitest';
import type { BoardNote } from '../rules';
import { CLAUDE_LEVELS } from '../players/levels';
import type { ClaudeLevelId } from '../players/levels';
import { describeBalls, describeOptions, placesOf } from './tableFacts';
import type { ApiPocket, ApiState } from '../api/types';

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

/** The cue ball straight behind the 3 on its way to the lower left pocket, the 11 out of the way */
const STRAIGHT: [number, number, number][] = [[0, 30, 30], [3, 15, 15], [11, 10, 80]];

describe('the table told to the commentator (SNKR-158)', () => {
    it('names the balls as in the tags, with their places up,right', () => {
        expect(placesOf(state(STRAIGHT, 'pro'))).toEqual({ 0: '30,30', 3: '15,15', 11: '10,80' });
        expect(describeBalls(state(STRAIGHT, 'pro'))).toBe('cue 30,30 | low 3(15,15); high 11(10,80) | to hit 3, all in sight, the nearest half a table away');
    });

    it('tells the pots by how hard they are for the player', () => {
        expect(describeOptions(state(STRAIGHT, 'pro'))[0]).toMatch(/^pot 3>lb SURE \(straight, cut 0°/);
        // a thin long cut: harder for the weaker one
        const thin: [number, number, number][] = [[0, 14, 60], [3, 15, 15], [11, 10, 90]];
        const grade = (level: ClaudeLevelId) => ['SURE', 'makeable', 'HARD', 'a gamble'].findIndex(each => describeOptions(state(thin, level))[0].includes(each));
        expect(grade('amateur')).toBeGreaterThan(grade('master'));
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

    it('tells no options in the turn of a human: they would be a hint', () => {
        expect(describeOptions(state(STRAIGHT, null))).toEqual([]);
    });
});
