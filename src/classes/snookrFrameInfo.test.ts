import { describe, expect, it } from 'vitest';
import type { BallType } from './SnookrBall';
import { getPointsRemaining, getSnookersRequired, isFrameBall } from './snookrFrameInfo';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import { ball, ballSet } from './testing';

const COLORS: BallType[] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];

function table(reds: number, colors: BallType[] = COLORS) {
    return ballSet(ball('white'), ...Array.from({ length: reds }, () => ball('red')), ...colors.map(color => ball(color)));
}

describe('points remaining', () => {
    // WPBSA Section 3 Rule 1(a)-(b): Reds and colours alternately, then the colours in ascending order
    it('147 on the full table', () => {
        expect(getPointsRemaining(new SnookrRuleExpectingRed(0), table(15))).toBe(147);
    });

    it('a colour after the red adds the black', () => {
        expect(getPointsRemaining(new SnookrRuleExpectingAnyColor(0), table(3))).toBe(3 * 8 + 27 + 7);
    });

    it('in the clearance only the colours are left', () => {
        expect(getPointsRemaining(new SnookrRuleExpectingColor(0, 'yellow'), table(0))).toBe(27);
        expect(getPointsRemaining(new SnookrRuleExpectingColor(0, 'pink'), table(0, ['pink', 'black']))).toBe(13);
    });

    it('a free ball counts as one more ball on', () => {
        expect(getPointsRemaining(new SnookrRuleFreeBall(0, 'red'), table(2))).toBe(3 * 8 + 27);
        expect(getPointsRemaining(new SnookrRuleFreeBall(0, 'blue'), table(0, ['blue', 'pink', 'black']))).toBe(5 + 18);
    });
});

// WPBSA Section 3 Rule 1(e): a player requiring more points than are left on the table needs snookers
describe('snookers required', () => {
    it.each([
        // score, opponent, remaining, snookers
        [0, 27, 27, 0],
        [0, 28, 27, 1],
        [0, 31, 27, 1],
        [0, 32, 27, 2],
        [40, 0, 7, 0],
        [0, 40, 7, 9],
    ])('%i against %i with %i left: %i', (score, opponentScore, remaining, snookers) => {
        expect(getSnookersRequired(score, opponentScore, remaining)).toBe(snookers);
    });
});

describe('frame ball', () => {
    it('the black in the black ball game and on a tie', () => {
        expect(isFrameBall(new SnookrRuleExpectingColor(0, 'black'), 0, 0, 7)).toBe(true);
        expect(isFrameBall(new SnookrRuleExpectingColor(1, 'black'), 50, 50, 7)).toBe(true);
    });

    it('the pink when the black alone cannot draw the opponent level', () => {
        expect(isFrameBall(new SnookrRuleExpectingColor(0, 'pink'), 50, 50, 13)).toBe(false);
        expect(isFrameBall(new SnookrRuleExpectingColor(0, 'pink'), 52, 50, 13)).toBe(true);
    });

    it('not when the opponent already needs snookers', () => {
        expect(isFrameBall(new SnookrRuleExpectingColor(0, 'pink'), 80, 50, 13)).toBe(false);
    });

    it('a red leaves its colour to the player only', () => {
        // 2 reds: 16 + 27 = 43 left; after the red 35 left for the opponent
        expect(isFrameBall(new SnookrRuleExpectingRed(0), 40, 5, 43)).toBe(true);
        expect(isFrameBall(new SnookrRuleExpectingRed(0), 30, 5, 43)).toBe(false);
    });

    it('a colour after a red counts as the yellow', () => {
        // 1 red: 8 + 27 + 7 = 42 left; after a colour 35
        expect(isFrameBall(new SnookrRuleExpectingAnyColor(0), 41, 7, 42)).toBe(true);
        expect(isFrameBall(new SnookrRuleExpectingAnyColor(0), 40, 7, 42)).toBe(false);
    });
});
