import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CueThoughts } from './CueThoughts';
import type { CueThought } from './CueThoughts';
import type { XY } from '../api/types';

/** The cue ball in the middle, a shot in the direction (degrees) */
const at = (degrees: number): CueThought => ({ aimAt: { x: 50 + 20 * Math.cos(degrees * Math.PI / 180), y: 50 + 20 * Math.sin(degrees * Math.PI / 180) } });

function setup(lasts = 0) {
    const shown: { thought: CueThought; pull: number; since: number | null }[] = [];
    const turn = { cueBall: { x: 50, y: 50 } as XY | null };
    const thoughts = new CueThoughts({
        cueBall: () => turn.cueBall,
        show: (thought, pull, since) => shown.push({ thought, pull, since }),
        lasts: () => lasts,
        hide: () => undefined,
        carry: () => undefined,
        random: () => 0,
    });
    /** The shots the cue feathered at, in order */
    const tried = () => shown.filter(each => each.pull > 0.5).map(each => each.thought).filter((each, index, all) => each !== all[index - 1]);
    return { thoughts, shown, turn, tried };
}

describe('the cue while Claude thinks (SNKR-140)', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('feathers at the shot tried, and goes on with the newest: those tried meanwhile are left out', async () => {
        const { thoughts, tried } = setup();
        const [first, second, third, fourth] = [0, 40, 80, 120].map(at);
        thoughts.add([first]);
        await vi.advanceTimersByTimeAsync(600);
        // the cue is still at the first one
        thoughts.add([second]);
        thoughts.add([third]);
        thoughts.add([fourth]);
        await vi.advanceTimersByTimeAsync(2500);

        expect(tried().slice(0, 2)).toEqual([first, fourth]);
        thoughts.stop();
    });

    it('swings over the shorter way, not in a jump', async () => {
        const { thoughts, shown } = setup();
        thoughts.add([at(170)]);
        await vi.advanceTimersByTimeAsync(1000);
        thoughts.add([at(-170)]);
        await vi.advanceTimersByTimeAsync(4000);
        // through 180°: the cue never points to the other side
        expect(shown.every(({ thought }) => thought.aimAt.x < 50)).toBe(true);
        expect(new Set(shown.map(({ thought }) => thought.aimAt.y.toFixed(2))).size).toBeGreaterThan(5);
        // told while it swings, not at the shots (SNKR-159)
        expect(shown.filter(({ since }) => since === null).length).toBeGreaterThan(5);
        expect(shown.filter(({ pull }) => pull > 0).every(({ since }) => since !== null)).toBe(true);
        thoughts.stop();
    });

    it('shows a few of a long list, not the ones that look the same', async () => {
        const { thoughts, tried } = setup();
        thoughts.add([...Array.from({ length: 50 }, (_, index) => at(index * 0.002)), at(60)]);
        await vi.advanceTimersByTimeAsync(5000);
        expect(new Set(tried()).size).toBe(2);
        thoughts.stop();

        const many = setup();
        many.thoughts.add(Array.from({ length: 50 }, (_, index) => at(index * 3)));
        await vi.advanceTimersByTimeAsync(30000);
        expect(new Set(many.tried()).size).toBe(4);
        many.thoughts.stop();
    });

    it('comes back to the shots before while nothing new comes', async () => {
        const { thoughts, tried } = setup();
        thoughts.add([at(0), at(40)]);
        await vi.advanceTimersByTimeAsync(20000);
        expect(tried().length).toBeGreaterThan(3);
        thoughts.stop();
    });

    it('goes on only when the balls of the shot have gone, and shows them again when it comes back (SNKR-164)', async () => {
        const { thoughts, shown } = setup(4000);
        const [first, second] = [at(0), at(40)];
        thoughts.add([first]);
        await vi.advanceTimersByTimeAsync(600);
        thoughts.add([second]);
        await vi.advanceTimersByTimeAsync(3000);
        expect(shown.every(({ thought }) => thought === first)).toBe(true);
        await vi.advanceTimersByTimeAsync(12000);
        expect(shown.some(({ thought }) => thought === second)).toBe(true);
        // each time from the start
        const starts = new Set(shown.filter(({ thought, since }) => thought === first && since !== null).map(({ since }) => since));
        expect(starts.size).toBeGreaterThan(1);
        thoughts.stop();
    });

    it('stops at once for the shot, and when the player may not play any more', async () => {
        const { thoughts, shown, turn } = setup();
        thoughts.add([at(0)]);
        await vi.advanceTimersByTimeAsync(500);
        thoughts.stop();
        const stopped = shown.length;
        await vi.advanceTimersByTimeAsync(10000);
        expect(shown).toHaveLength(stopped);

        thoughts.add([at(0)]);
        await vi.advanceTimersByTimeAsync(500);
        turn.cueBall = null;
        const over = shown.length;
        await vi.advanceTimersByTimeAsync(10000);
        expect(shown).toHaveLength(over);
    });
});
