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
        // a tag alone between two commas, or after a colon at the end
        expect(withoutTags('Into the corner, [6>lb], a thin cut.')).toBe('Into the corner, a thin cut.');
        expect(withoutTags('Nearly straight: [6>lb].')).toBe('Nearly straight.');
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

    it('no place in numbers is read aloud, the sentences stay whole (SNKR-207; the words of the match 20261225-113812)', () => {
        const said = (words: string) => read(words).text;
        expect(said('Z dobrego miejsca, 19,2, czwórka do lewego górnego to łatwe wbicie. [x 19,2]')).toBe('Z dobrego miejsca, czwórka do lewego górnego to łatwe wbicie.');
        expect(said('Z 22,33 ósemka do środkowej górnej to łatwe wbicie. [x 22,33]')).toBe('Ósemka do środkowej górnej to łatwe wbicie.');
        expect(said('Biała ustawiona na 24,63, więc ja bym tu nie szukał cudów')).toBe('Biała ustawiona, więc ja bym tu nie szukał cudów');
        expect(said('Claude 2 ma białą przy 18,23 i trzy bile do wyjęcia.')).toBe('Claude 2 ma białą i trzy bile do wyjęcia.');
        expect(said('Claude 1 ma białą przy 18,63 i nie ma prostego wbicia')).toBe('Claude 1 ma białą i nie ma prostego wbicia');
        // the drawing stays at its word, and the commentator is told
        const { text, drawings, problems } = read('Biała przy 18,23, a [6>lb] szóstka czeka.');
        expect(text.slice(drawings[0].at)).toBe('szóstka czeka.');
        expect(problems).toEqual(['"przy 18,23" was not read aloud: say the place in words, the numbers go only into a tag']);
    });

    it('the names of the reds are for the tags only (SNKR-192; the words of trial commentaries)', () => {
        const said = (words: string) => read(words).text;
        expect(said('Czerwone r9 i r12 da się wbić od górnej bandy.')).toBe('Czerwone da się wbić od górnej bandy.');
        expect(said('Pewna kombinacja, r10 i r8 do prawej dolnej łuzy.')).toBe('Pewna kombinacja, do prawej dolnej łuzy.');
        expect(read('Czerwona r10 czeka.').problems).toEqual(['"r10" was not read aloud: say where the red is, its name goes only into a tag']);
        // an ordinary word is none, and the tag stays one
        expect(said('Rok 2026, rok r. i czerwona')).toBe('Rok 2026, rok r. i czerwona');
        expect(read('[r4] Ta czerwona.').problems).toEqual(['[r4]: no ball r4 on the table']);
    });

    it('the score and ordinary numbers are read (SNKR-207)', () => {
        for (const words of [
            'Prowadzi 2-1, a w partii 34:12.', 'Biała przeszła 2,5 metra i stanęła.', 'Zostały 4 bile: 2,3,7 i 9.', 'Bile 5,6 i 7 stoją razem.',
            'Claude 1 wygrywa 3 do 1.', 'To już 27 punktów, 12 sekund do końca.', 'Szansa jak 1,5 % na loterii.', 'He leads 40 to 8, 2,5 metres of green.', 'Sto, a nawet 147.',
        ]) {
            expect(read(words)).toMatchObject({ text: words, problems: [] });
        }
    });

    it('two take turns: who speaks is not read, and only the first one draws (SNKR-173)', () => {
        const { text, turns, drawings, problems } = read('1: Look, [6>lb] the six.\n2: I see [3] it.\n1: Good.');
        expect(text).toBe('Look, the six. I see it. Good.');
        expect(turns.map(({ at, who }) => [who, text.slice(at, at + 4)])).toEqual([[0, 'Look'], [1, 'I se'], [0, 'Good']]);
        expect(drawings).toHaveLength(1);
        expect(problems).toEqual(['[3]: only 1 draws']);
        // in one line, and begun without saying who
        expect(read('No i proszę. 2: Mówiłam.')).toMatchObject({ text: 'No i proszę. Mówiłam.', turns: [{ at: 0, who: 0 }, { at: 13, who: 1 }] });
        expect(withoutTags('1: One.\n2: Two.')).toBe('One. Two.');
        // the score and a list are no speakers
        for (const words of ['Prowadzi 2: 1 w meczu.', 'Frame 2: here we go.', 'Jest remis. 1:1 w meczu.']) {
            expect(read(words)).toMatchObject({ text: words, turns: [] });
        }
    });

    it('names a ball by its number, a snooker one by the colour, a red with its id', () => {
        expect(ballName({ id: 4, type: 'pool', number: 9 })).toBe('9');
        expect(ballName({ id: 4, type: 'black', number: null })).toBe('black');
        expect(ballName({ id: 4, type: 'red', number: null })).toBe('r4');
    });
});
