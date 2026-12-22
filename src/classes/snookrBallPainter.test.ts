import { describe, expect, it } from 'vitest';
import { ENGLISH_RED, ENGLISH_YELLOW, POOL_BALL_COLORS, POOL_WHITE, poolBallLook } from './snookrBallPainter';

describe('poolBallLook', () => {
    it('numbered: solids 1-8, stripes 9-15 in the colours of 1-7, a plain cue ball', () => {
        expect(poolBallLook(0)).toEqual({ base: POOL_WHITE, stripe: null, number: null });
        expect(poolBallLook(3)).toEqual({ base: POOL_BALL_COLORS[3], stripe: null, number: 3 });
        expect(poolBallLook(8)).toEqual({ base: POOL_BALL_COLORS[8], stripe: null, number: 8 });
        expect(poolBallLook(11)).toEqual({ base: POOL_WHITE, stripe: POOL_BALL_COLORS[3], number: 11 });
    });

    it('red and yellow: 1-7 red, 9-15 yellow without numbers but with a print, the numbered black 8', () => {
        expect(poolBallLook(2, 'redYellow')).toEqual({ base: ENGLISH_RED, stripe: null, number: null, print: true });
        expect(poolBallLook(14, 'redYellow')).toEqual({ base: ENGLISH_YELLOW, stripe: null, number: null, print: true });
        expect(poolBallLook(8, 'redYellow')).toEqual(poolBallLook(8));
        expect(poolBallLook(0, 'redYellow')).toEqual({ base: POOL_WHITE, stripe: null, number: null, print: false });
    });
});
