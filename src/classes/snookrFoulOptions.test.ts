import { describe, expect, it } from 'vitest';
import { getFoulOptions, MAX_MISSES } from './snookrFoulOptions';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import { ball, R, shot } from './testing';

/**
 * The choice after a foul: player 0 committed it, player 1 decides.
 */
describe('options after a foul', () => {
    const rule = new SnookrRuleExpectingRed(0);
    const nextRule = new SnookrRuleExpectingRed(1);

    // WPBSA Section 3 Rule 10(h)(ii) (offender plays again if requested) and Rule 14(b) (after a miss: from the position left or the original position)
    it('a miss: the other player plays, the offender plays again, or the balls are put back', () => {
        const options = getFoulOptions(rule, shot(), nextRule, false, 0);

        expect(options.map(option => option.kind)).toEqual(['incoming', 'offenderAgain', 'restore']);

        const [incoming, offenderAgain, restore] = options;
        expect(incoming.rule).toBe(nextRule);
        expect(offenderAgain.rule).toBeInstanceOf(SnookrRuleExpectingRed);
        expect(offenderAgain.rule.getPlayer()).toBe(0);
        // the offender plays the same shot again from the position before it
        expect(restore.rule).toBe(rule);
        expect(restore.settingCueBall).toBe(false);
    });

    // WPBSA Section 3 Rule 14(d) (misses in a row); simplified here to a limit of MAX_MISSES restores, without the frame being awarded
    it('the balls are put back at most MAX_MISSES times in a row', () => {
        for (let missCount = 0; missCount < MAX_MISSES; missCount++) {
            expect(getFoulOptions(rule, shot(), nextRule, false, missCount).map(option => option.kind)).toContain('restore');
        }
        expect(getFoulOptions(rule, shot(), nextRule, false, MAX_MISSES).map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 2 Rule 21(a): a miss is when the cue-ball fails to first contact a ball on
    it('a foul after hitting the ball on is no miss', () => {
        const red = ball('red', 10, 0);
        const white = ball('white');
        const options = getFoulOptions(rule, shot({ firstTouched: red, potted: [white] }), nextRule, true, 0);
        expect(options.map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 3 Rule 10(f): the next stroke is played from in-hand if the cue-ball is not in play
    it('the cue ball in hand goes with both players playing from the position', () => {
        const options = getFoulOptions(rule, shot({ potted: [ball('white')] }), nextRule, true, 0);
        expect(options.map(option => option.settingCueBall)).toEqual([true, true, false]);
    });

    // WPBSA Section 3 Rule 12(f): the free ball option becomes void when the offender is asked to play again
    it('a free ball goes with the other player only, the offender plays the ball on', () => {
        const freeBall = new SnookrRuleFreeBall(1, 'pink');
        const options = getFoulOptions(new SnookrRuleExpectingColor(0, 'pink'), shot(), freeBall, false, 0);
        expect(options[0].rule).toBe(freeBall);
        expect(options[1].rule.toString()).toBe('SnookrRuleExpectingColor: pink');
        expect(options[1].rule.getPlayer()).toBe(0);

        const freeBallOnRed = getFoulOptions(rule, shot(), new SnookrRuleFreeBall(1, 'red'), false, 0)[1].rule;
        expect(freeBallOnRed).toBeInstanceOf(SnookrRuleExpectingRed);
        expect(freeBallOnRed.getPlayer()).toBe(0);
    });

    // WPBSA Section 3 Rule 14(a)(i): no FOUL AND A MISS when a player required penalty points before or after the stroke
    it('no miss when a player needs penalty points', () => {
        expect(getFoulOptions(rule, shot(), nextRule, false, 0, true).map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 3 Rule 19(a), (b)(iii): Six Reds Snooker - no more than five misses; at the fifth the other player
    // may play the cue ball from anywhere, without the free ball
    it('six reds: four misses put back, the fifth gives the cue ball from anywhere', () => {
        for (let missCount = 0; missCount < 4; missCount++) {
            expect(getFoulOptions(rule, shot(), nextRule, false, missCount, false, 5, true).map(option => option.kind)).toEqual(['incoming', 'offenderAgain', 'restore']);
        }
        const fifth = getFoulOptions(rule, shot(), new SnookrRuleFreeBall(1, 'red'), false, 4, false, 5, true);
        expect(fifth.map(option => option.kind)).toEqual(['incoming', 'offenderAgain', 'anywhere']);
        expect(fifth[2].rule).toBeInstanceOf(SnookrRuleExpectingRed);
        expect(fifth[2].rule.getPlayer()).toBe(1);
        expect(fifth[2].settingCueBall).toBe(true);
        // not when a player needs penalty points
        expect(getFoulOptions(rule, shot(), nextRule, false, 4, true, 5, true).map(option => option.kind)).toEqual(['incoming', 'offenderAgain']);
    });

    // WPBSA Section 2 Rule 21(a) and Section 3 Rule 8(b)
    it('moving a touching ball not on is a miss, moving a touching ball on is not', () => {
        const blue = ball('blue', 2 * R, 0);
        const red = ball('red', 2 * R, 0);
        expect(getFoulOptions(rule, shot({ firstTouched: blue, touching: [blue], pushed: blue }), nextRule, false, 0).map(option => option.kind)).toContain('restore');
        expect(getFoulOptions(rule, shot({ firstTouched: red, touching: [red], pushed: red }), nextRule, false, 0).map(option => option.kind)).not.toContain('restore');
    });
});
