import { describe, expect, it } from 'vitest';
import { ballName, readCommentary, withoutTags } from './commentaryDrawing';
import type { LineScene } from '../shots/shotLines';
import type { ApiPocket } from '../api/types';

const mouth = (x1: number, y1: number, x2: number, y2: number) => ({ from: { x: x1, y: y1 }, to: { x: x2, y: y2 }, radius: 0.5 });

/** A table 50 × 100 with its lower left corner at 10,10; balls of the radius 1: the cue ball, the 3, the 6 */
const pockets: ApiPocket[] = [
    { id: 0, x: 61, y: 9, radius: 3, along: 'left', across: 'top', mouth: mouth(56, 10, 60, 14) },
    { id: 1, x: 9, y: 9, radius: 3, along: 'left', across: 'bottom', mouth: mouth(10, 14, 14, 10) },
    { id: 2, x: 61, y: 111, radius: 3, along: 'right', across: 'top', mouth: mouth(56, 110, 60, 106) },
];
const scene: LineScene = {
    bounds: { x0: 10, x1: 60, y0: 10, y1: 110 },
    pockets,
    balls: [{ x: 35, y: 80, radius: 1 }, { x: 30, y: 60, radius: 1 }, { x: 25, y: 40, radius: 1 }],
    cue: 0,
};
const names = ['0', '3', '6'];
const read = (text: string) => readCommentary(text, scene, names);

describe('what the commentator draws at its words (SNKR-158)', () => {
    it('is read out of the words, each drawing at the character of its word', () => {
        const { text, drawings, problems } = read('Look: [6>lb] the six goes there [x 5,20], and stops [wipe].');
        expect(text).toBe('Look: the six goes there, and stops.');
        expect(problems).toEqual([]);
        expect(drawings.map(({ at }) => text.slice(0, at))).toEqual(['Look: ', 'Look: the six goes there', 'Look: the six goes there, and stops']);
        expect(drawings[0].shapes).toMatchObject([{ kind: 'ball', ball: { x: 25, y: 40 }, ways: [[{ x: 25, y: 40 }, expect.anything()]], through: [] }]);
        // up, right from the lower left corner of the cloth
        expect(drawings[1].shapes).toEqual([{ kind: 'spot', at: { x: 15, y: 30 }, radius: 1 }]);
        expect(drawings[2]).toMatchObject({ shapes: [], wipe: true });
        expect(withoutTags('Look: [6>lb] the six')).toBe('Look: the six');
    });

    it('draws a ring, an area, a way off a cushion and a combination, a few at one word', () => {
        const { drawings, problems } = read('[6; ~ 24,84 13 8 30] Here [6>lt/x0] or [3+6>lb] so');
        expect(problems).toEqual([]);
        expect(drawings[0].shapes).toMatchObject([{ kind: 'ball', ways: [] }, { kind: 'area', at: { x: 34, y: 94 }, up: 13, right: 8, turn: 30 }]);
        const [bank] = drawings[1].shapes;
        expect(bank.kind === 'ball' && bank.ways[0]).toHaveLength(3);
        // the cushion x0 is the lower one: the centre of the ball a radius off it
        expect(bank.kind === 'ball' && bank.ways[0][1].x).toBeCloseTo(11);
        const [combo] = drawings[2].shapes;
        expect(combo).toMatchObject({ kind: 'ball', ball: { x: 25, y: 40 }, through: [{ x: 30, y: 60 }] });
        expect(combo.kind === 'ball' && combo.ways).toHaveLength(2);
    });

    it('the words are not lost with a wrong tag: it is left out and told', () => {
        const { text, drawings, problems } = read('A [9] b [6>xx] c [6>lb/z] d [x 500,1] e [~ 5,5] f [dunno!] g [3+6] h [6] i');
        expect(text).toBe('A b c d e f g h i');
        expect(drawings).toHaveLength(1);
        expect(problems).toHaveLength(7);
        expect(problems[0]).toBe('[9]: no ball 9 on the table');
    });

    it('names a ball by its number, a snooker one by the colour, a red with its id', () => {
        expect(ballName({ id: 4, type: 'pool', number: 9 })).toBe('9');
        expect(ballName({ id: 4, type: 'black', number: null })).toBe('black');
        expect(ballName({ id: 4, type: 'red', number: null })).toBe('r4');
    });
});
