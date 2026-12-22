import { describe, expect, it } from 'vitest';
import type { SnookerBallOn, Turn } from './ballOn';
import { getFoulOptions, MAX_MISSES } from './foulOptions';
import { ball, colorOn, freeBallOn, R, RED, shot } from '../testing';

function turn(player: number, ballOn: SnookerBallOn): Turn {
    return { player, ballOn };
}

/**
 * The choice after a foul: player 0 committed it, player 1 decides.
 */
describe('options after a foul', () => {
    const fouled = turn(0, RED);
    const next = turn(1, RED);

    // WPBSA Section 3 Rule 10(h)(ii) (offender plays again if requested) and Rule 14(b) (after a miss: from the position left or the original position)
    it('a miss: the other player plays, the offender plays again, or the balls are put back', () => {
        const options = getFoulOptions(fouled, shot(), next, false, 0);

        expect(options.map(option => option.kind)).toEqual(['incoming', 'offenderAgain', 'restore']);

        const [incoming, offenderAgain, restore] = options;
        expect(incoming.turn).toBe(next);
        expect(offenderAgain.turn).toEqual(turn(0, RED));
        // the offender plays the same shot again from the position before it
        expect(restore.turn).toBe(fouled);
        expect(restore.settingCueBall).toBe(false);
    });

    // WPBSA Section 3 Rule 14(d) (misses in a row); simplified here to a limit of MAX_MISSES restores, without the frame being awarded
    it('the balls are put back at most MAX_MISSES times in a row', () => {
        for (let missCount = 0; missCount < MAX_MISSES; missCount++) {
            expect(getFoulOptions(fouled, shot(), next, false, missCount).map(option => option.kind)).toContain('restore');
        }
        expect(getFoulOptions(fouled, shot(), next, false, MAX_MISSES).map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 2 Rule 21(a): a miss is when the cue-ball fails to first contact a ball on
    it('a foul after hitting the ball on is no miss', () => {
        const red = ball('red', 10, 0);
        const white = ball('white');
        const options = getFoulOptions(fouled, shot({ firstTouched: red, potted: [white] }), next, true, 0);
        expect(options.map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 3 Rule 10(f): the next stroke is played from in-hand if the cue-ball is not in play
    it('the cue ball in hand goes with both players playing from the position', () => {
        const options = getFoulOptions(fouled, shot({ potted: [ball('white')] }), next, true, 0);
        expect(options.map(option => option.settingCueBall)).toEqual([true, true, false]);
    });

    // WPBSA Section 3 Rule 12(f): the free ball option becomes void when the offender is asked to play again
    it('a free ball goes with the other player only, the offender plays the ball on', () => {
        const freeBall = turn(1, freeBallOn('pink'));
        const options = getFoulOptions(turn(0, colorOn('pink')), shot(), freeBall, false, 0);
        expect(options[0].turn).toBe(freeBall);
        expect(options[1].turn).toEqual(turn(0, colorOn('pink')));

        expect(getFoulOptions(fouled, shot(), turn(1, freeBallOn('red')), false, 0)[1].turn).toEqual(turn(0, RED));
    });

    // WPBSA Section 3 Rule 14(a)(i): no FOUL AND A MISS when a player required penalty points before or after the stroke
    it('no miss when a player needs penalty points', () => {
        expect(getFoulOptions(fouled, shot(), next, false, 0, true).map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 3 Rule 19(a), (b)(iii): Six Reds Snooker - no more than five misses; at the fifth the other player
    // may play the cue ball from anywhere, without the free ball
    it('six reds: four misses put back, the fifth gives the cue ball from anywhere', () => {
        for (let missCount = 0; missCount < 4; missCount++) {
            expect(getFoulOptions(fouled, shot(), next, false, missCount, false, 5, true).map(option => option.kind)).toEqual(['incoming', 'offenderAgain', 'restore']);
        }
        const fifth = getFoulOptions(fouled, shot(), turn(1, freeBallOn('red')), false, 4, false, 5, true);
        expect(fifth.map(option => option.kind)).toEqual(['incoming', 'offenderAgain', 'anywhere']);
        expect(fifth[2].turn).toEqual(turn(1, RED));
        expect(fifth[2].settingCueBall).toBe(true);
        // not when a player needs penalty points
        expect(getFoulOptions(fouled, shot(), next, false, 4, true, 5, true).map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 2 Rule 21(a) and Section 3 Rule 8(b)
    it('moving a touching ball not on is a miss, moving a touching ball on is not', () => {
        const blue = ball('blue', 2 * R, 0);
        const red = ball('red', 2 * R, 0);
        expect(getFoulOptions(fouled, shot({ firstTouched: blue, touching: [blue], pushed: blue }), next, false, 0).map(option => option.kind)).toContain('restore');
        expect(getFoulOptions(fouled, shot({ firstTouched: red, touching: [red], pushed: red }), next, false, 0).map(option => option.kind)).not.toContain('restore');
    });
});
