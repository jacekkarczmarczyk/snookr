import { penLeft, penTime } from '../drawing/penPainter';
import type { PenMark } from '../drawing/penPainter';
import type { ApiMessage } from '../api/types';

/** ms: how long the drawing is still seen after the words, when the thinking of Claude comes back after it */
const AFTER_WORDS = 2500;

/**
 * The drawing of the commentator (SNKR-158) as far as its voice has come: each shape is drawn at its word, one after
 * another with the same pen; the first one of new words takes the place of the drawing of the words before.
 */
export class CommentatorPen {
    private marks: PenMark[] = [];
    /** The words drawn to now, and how many of their drawings are drawn */
    private message: number | null = null;
    private drawn = 0;
    /** When the pen is free */
    private free = 0;

    /**
     * @param show the marks on the table; their clock is that of `now` below (performance.now())
     */
    constructor(private readonly show: (marks: readonly PenMark[]) => void) {}

    /** The voice has come to the character of the words */
    heard({ id, drawings = [] }: Pick<ApiMessage, 'id' | 'drawings'>, character: number, now: number): void {
        if (id !== this.message) {
            this.message = id;
            this.drawn = 0;
        }
        const from = this.drawn;
        for (; this.drawn < drawings.length && drawings[this.drawn].at <= character; this.drawn++) {
            const { shapes, wipe } = drawings[this.drawn];
            if (wipe || this.drawn === 0) {
                this.wipe(now);
            }
            shapes.forEach(shape => {
                const since = Math.max(now, this.free);
                this.marks.push({ shape, since, gone: null });
                this.free = since + penTime(shape);
            });
        }
        if (this.drawn > from) {
            this.show([...this.marks]);
        }
    }

    /**
     * The words are over: what is left of them is drawn
     *
     * @param stays till the shot; else the drawing goes out after a moment
     */
    ended(message: Pick<ApiMessage, 'id' | 'drawings'>, stays: boolean, now: number): void {
        this.heard(message, Infinity, now);
        if (stays || !this.marks.length) {
            return;
        }
        const gone = Math.max(now, this.free) + AFTER_WORDS;
        this.marks = this.marks.map(mark => mark.gone === null ? { ...mark, gone } : mark);
        this.show([...this.marks]);
    }

    /** At once, with the shot */
    clear(): void {
        this.free = 0;
        if (this.marks.length) {
            this.marks = [];
            this.show([]);
        }
    }

    /** What is seen goes out, what the pen has not come to yet is not drawn */
    private wipe(now: number): void {
        this.marks = penLeft(this.marks, now).filter(({ since }) => since < now).map(mark => ({ ...mark, gone: Math.min(mark.gone ?? now, now) }));
        this.free = now;
    }
}
