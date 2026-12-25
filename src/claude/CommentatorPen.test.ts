import { describe, expect, it } from 'vitest';
import { penLeft, penMoves, penTime } from '../drawing/penPainter';
import type { PenMark, PenShape } from '../drawing/penPainter';
import { CommentatorPen } from './CommentatorPen';

const spot = (x: number): PenShape => ({ kind: 'spot', at: { x, y: 0 }, radius: 1 });
const CROSS = penTime(spot(0));

function setup() {
    let marks: readonly PenMark[] = [];
    const pen = new CommentatorPen(shown => marks = shown);
    const seen = (now: number) => penLeft(marks, now).filter(({ since, gone }) => since <= now && (gone === null || now < gone)).map(({ shape }) => shape.kind === 'spot' ? shape.at.x : null);
    return { pen, seen, marks: () => marks };
}

describe('the pen of the commentator (SNKR-158)', () => {
    const first = { id: 1, drawings: [{ at: 0, shapes: [spot(1), spot(2)] }, { at: 20, shapes: [spot(3)] }] };

    it('draws each shape at its word, one after another', () => {
        const { pen, seen, marks } = setup();
        pen.heard(first, 0, 1000);
        expect(seen(1000)).toEqual([1]);
        expect(seen(1000 + CROSS)).toEqual([1, 2]);
        pen.heard(first, 10, 3000);
        expect(marks()).toHaveLength(2);
        pen.heard(first, 21, 3000);
        expect(seen(3000)).toEqual([1, 2, 3]);
        expect(penMoves(marks(), 3000)).toBe(true);
        expect(penMoves(marks(), 3000 + CROSS)).toBe(false);
    });

    it('goes out a moment after the words, or stays till the shot', () => {
        const { pen, seen, marks } = setup();
        pen.heard(first, 0, 0);
        // what the voice did not come to is drawn at the end
        pen.ended(first, false, 5000);
        expect(seen(5000)).toEqual([1, 2, 3]);
        expect(seen(20_000)).toEqual([]);
        expect(penLeft(marks(), 20_000)).toEqual([]);

        const other = setup();
        other.pen.heard(first, 0, 0);
        other.pen.ended(first, true, 5000);
        expect(other.seen(20_000)).toEqual([1, 2, 3]);
        other.pen.clear();
        expect(other.marks()).toEqual([]);
    });

    it('the drawing of new words takes the place of the old one, and so does a wipe', () => {
        const { pen, seen } = setup();
        pen.heard(first, 100, 0);
        pen.heard({ id: 2, drawings: [{ at: 5, shapes: [spot(4)] }, { at: 30, shapes: [], wipe: true }] }, 0, 5000);
        expect(seen(5000)).toEqual([1, 2, 3]);
        pen.heard({ id: 2, drawings: [{ at: 5, shapes: [spot(4)] }, { at: 30, shapes: [], wipe: true }] }, 6, 6000);
        expect(seen(6000)).toEqual([4]);
        pen.heard({ id: 2, drawings: [{ at: 5, shapes: [spot(4)] }, { at: 30, shapes: [], wipe: true }] }, 40, 8000);
        expect(seen(8000)).toEqual([]);
    });
});
