import { describe, expect, it } from 'vitest';
import { nineBall, RotationRuleset, TEN_BALL_EARLY_TEN, WPA_NINE_BALL, WPA_TEN_BALL } from './RotationRuleset';
import type { RotationOptions, RotationState } from './RotationRuleset';
import { poolBalls, poolShot, poolTable, position } from '../testing';
import type { PoolShot, TestBall } from '../testing';

function table(options: RotationOptions) {
    const { cue, n, context } = poolBalls(options.moneyBall, 150);
    const ruleset = new RotationRuleset(options, { table: poolTable() });
    const start = ruleset.startFrame(0, context.balls);
    return { cue, n, ruleset, context, start };
}

const play = poolShot;

const THREE_BALLS = nineBall({ breakBox: false, threeBalls: true });

/** A break with the object balls that went over the head string and came back (the head string of the tests: y = 50) */
function playBreak(cue: TestBall, spec: PoolShot, over: TestBall[]) {
    const shotData = play(cue, spec);
    const log = shotData.getLog();
    const track = (y: number) => log.track(over.map(ball => ball.setPosition(position(ball.getPosition().getX(), y))));
    track(150);
    track(45);
    track(150);
    return shotData;
}

function afterBreak(state: RotationState, ballOn = 1): RotationState {
    return { ...state, isBreak: false, inHand: null, ballOn };
}

// WPA 3.14, 5.7: exceeding the time limit is a standard foul, the cue ball in hand anywhere; 5.8: it counts as one
// of three fouls in a row
it('the shot clock runs out: a foul, the cue ball in hand', () => {
    const { ruleset, start } = table(WPA_NINE_BALL);
    const outcome = ruleset.timeFoul(afterBreak(start, 3));

    expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'time' }, decides: null, foulsInRow: 1 });
    expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'anywhere', ballOn: 3, fouls: [1, 0] } });

    const third = ruleset.timeFoul({ ...afterBreak(start), fouls: [2, 0] });
    expect(third.winner).toBe(1);
});

describe('9-ball (WPA 5)', () => {
    // WPA 5.3(a): the break from the kitchen, the 1 is the ball on
    it('the break starts in the kitchen with the 1 on', () => {
        const { ruleset, start } = table(WPA_NINE_BALL);
        expect(start).toMatchObject({ isBreak: true, ballOn: 1, inHand: 'kitchen' });
        expect(ruleset.cueBallZone(start)).toBe('kitchen');
    });

    // WPA 5.3(b), 5.7: no pot and fewer than four balls to the rails is a foul, the cue ball in hand anywhere
    it('a break without a pot and four balls to the rails is a foul', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), rails: [n(1), n(2), n(3)] }), context);

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'breakRails', reached: 3, required: 4 }, decides: null, foulsInRow: 1 });
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'anywhere', fouls: [1, 0] } });
    });

    // WPA 5.3(c), Regulation 16: fewer than three object balls pocketed or over the head string, but otherwise a legal break:
    // the other player accepts the table without a push out, or hands the shot back to the breaker, who may push out
    it('the three-ball break rule: two balls are an illegal break, no foul', () => {
        const { cue, n, ruleset, context, start } = table(THREE_BALLS);
        const outcome = ruleset.evaluate(start, playBreak(cue, { first: n(1), potted: [n(4)] }, [n(2)]), context);

        expect(outcome.message).toEqual({ kind: 'illegalBreak', decides: 1, shortfall: { unit: 'headString', reached: 2, required: 3 } });
        expect(outcome.choices.map(next => [next.state.player, next.state.pushOutAllowed, next.cueBallInHand])).toEqual([[1, false, false], [0, true, false]]);
        expect(outcome.choices[0].state.fouls).toEqual([0, 0]);
    });

    // Regulation 16(1): pocketed, over the head string, or a combination of both
    it('three balls pocketed or over the head string are enough', () => {
        [[0, 3], [1, 2], [3, 0]].forEach(([pottedCount, overCount]) => {
            const { cue, n, ruleset, context, start } = table(THREE_BALLS);
            const potted = [n(2), n(3), n(4)].slice(0, pottedCount);
            const over = [n(5), n(6), n(7)].slice(0, overCount);
            const outcome = ruleset.evaluate(start, playBreak(cue, { first: n(1), potted, rails: [n(1), n(5), n(6), n(7)] }, over), context);
            expect(outcome.message).toBeNull();
            expect(outcome.choices[0].state).toMatchObject({ player: pottedCount ? 0 : 1, pushOutAllowed: true });
        });
    });

    // Regulation 16(5): the 9 pocketed on an illegal break is spotted
    it('the 9 on an illegal break is spotted and does not win', () => {
        const { cue, n, ruleset, context, start } = table(THREE_BALLS);
        const outcome = ruleset.evaluate(start, playBreak(cue, { first: n(1), potted: [n(9)] }, [n(2)]), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot).toEqual([n(9)]);
        expect(outcome.message).toMatchObject({ kind: 'illegalBreak', shortfall: { reached: 2 } });
    });

    // WPA 5.3(b) before Regulation 16(2) ("otherwise makes a legal break"): a foul stays a foul
    it('too few balls to the rails is a foul, not only an illegal break', () => {
        const { cue, n, ruleset, context, start } = table(THREE_BALLS);
        expect(ruleset.evaluate(start, play(cue, { first: n(1), rails: [n(1)] }), context).message).toMatchObject({ kind: 'poolFoul' });
    });

    // World Nineball Tour Event Rules 2026, "Break Box": the box without the three-ball rule; Regulation 16: the three-ball rule
    // without the box
    it('the break box and the three-ball rule are played each on its own', () => {
        [true, false].forEach(breakBox => [true, false].forEach((threeBalls) => {
            const { cue, n, ruleset, context, start } = table(nineBall({ breakBox, threeBalls }));
            expect(ruleset.cueBallZone(start)).toBe(breakBox ? 'breakBox' : 'kitchen');
            const { message } = ruleset.evaluate(start, playBreak(cue, { first: n(1), potted: [n(4)] }, []), context);
            expect(message?.kind ?? null).toBe(threeBalls ? 'illegalBreak' : null);
        }));
    });

    // WPA 5.4: after a legal break the next shot may be a push out
    it('a legal break allows a push out on the next shot', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(start, playBreak(cue, { first: n(1), rails: [n(1), n(2), n(3), n(4)] }, [n(1), n(2), n(3)]), context);
        const next = outcome.choices[0].state;

        expect(next).toMatchObject({ player: 1, pushOutAllowed: true, isBreak: false });
        expect(ruleset.getNotes(next, context, 'aiming')[1]).toContainEqual({ kind: 'pushOutAllowed' });
        expect(ruleset.canPushOut(next)).toBe(true);
        // WPA 5: 9-ball is not a call-shot game
        expect(ruleset.callOptions(next)).toBeNull();
    });

    // WPA 6.5: in 10-ball the ball and the pocket are called, with no "safety" call; the break is not called
    it('10-ball: the ball and the pocket are called after the break', () => {
        const { ruleset, start } = table(WPA_TEN_BALL);
        expect(ruleset.callOptions(start)).toBeNull();
        expect(ruleset.callOptions(afterBreak(start))).toEqual({ pocket: true, safety: false });
    });

    // WPA 5.4: on a push out 3.2 and 3.3 are suspended; the other player chooses who shoots
    it('a push out: no wrong ball, no rail; the other player chooses', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const state: RotationState = { ...afterBreak(start), player: 1, pushOutAllowed: true };
        const outcome = ruleset.evaluate(state, play(cue, { first: n(5), call: { pushOut: true } }), context);

        expect(outcome.message).toEqual({ kind: 'pushOut', decides: 0 });
        expect(outcome.choices.map(next => [next.state.player, next.state.pushOutAllowed])).toEqual([[0, false], [1, false]]);
    });

    // WPA 5.4: the push out is only for the shot right after the break
    it('a push out later is a normal shot', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(5), call: { pushOut: true } }), context);

        expect(outcome.message).toEqual({
            kind: 'poolFoul', offender: 0, foul: { kind: 'wrongBallFirst', hit: n(5), ballOn: { kind: 'number', number: 1 } }, decides: null, foulsInRow: 1,
        });
    });

    // WPA 5.6: the 9 pocketed on a push out is spotted
    it('the 9 on a push out is spotted', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate({ ...afterBreak(start), pushOutAllowed: true }, play(cue, { first: n(4), potted: [n(9)], call: { pushOut: true } }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot).toEqual([n(9)]);
    });

    // WPA 5.5: any legal pot continues; the next ball on is the lowest left
    it('a legal pot continues with the next lowest ball', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(1), n(6)] }), context);

        expect(outcome.choices[0].state).toMatchObject({ player: 0, ballOn: 2 });
    });

    // WPA 5.5: the 9 legally pocketed on any shot wins, also early by a combination
    it('the 9 on a combination wins', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        expect(ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(9)] }), context).winner).toBe(0);
    });

    // WPA 5.5: the 9 on a legal break wins
    it('the 9 on the break wins', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        expect(ruleset.evaluate(start, playBreak(cue, { first: n(1), potted: [n(9)] }, [n(2), n(3)]), context).winner).toBe(0);
    });

    // WPA 3.2, 5.6, 5.7: the 9 pocketed on a foul is spotted, the cue ball in hand
    it('the 9 on a foul is spotted', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(3), potted: [n(9)] }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot.length).toBe(1);
        expect(outcome.choices[0].state).toMatchObject({ player: 1, inHand: 'anywhere', ballOn: 1 });
    });

    // WPA 3.3: no pot and no rail after the contact is a foul
    it('no rail after contact is a foul', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        expect(ruleset.evaluate(afterBreak(start), play(cue, { first: n(1) }), context).message).toMatchObject({ kind: 'poolFoul', foul: { kind: 'noRailAfterContact' } });
        expect(ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), rails: [n(1)] }), context).message).toBeNull();
    });

    // WPA 3.13, 5.8: three fouls in a row lose the rack; the player on two fouls is warned
    it('three fouls in a row lose the rack', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const two: RotationState = { ...afterBreak(start), fouls: [2, 0] };

        expect(ruleset.getNotes(two, context, 'aiming')[0]).toContainEqual({ kind: 'twoFoulsInRow' });
        expect(ruleset.evaluate(two, play(cue, { first: n(3), rails: [n(3)] }), context).winner).toBe(1);
    });

    // WPA 3.13: a legal shot ends the run of fouls
    it('a legal shot resets the fouls', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate({ ...afterBreak(start), fouls: [2, 1] }, play(cue, { first: n(1), rails: [n(1)] }), context);

        expect(outcome.choices[0].state.fouls).toEqual([0, 1]);
    });
});

describe('10-ball (WPA 6)', () => {
    // WPA 6.5, 6.6: a ball pocketed without making the called shot - the other player chooses who shoots
    it('a pot that was not called: the other player chooses', () => {
        const { cue, n, ruleset, context, start } = table(WPA_TEN_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(4)], call: { ball: n(1), pocket: 2 } }), context);

        expect(outcome.message).toEqual({ kind: 'uncalledPot', decides: 1 });
        expect(outcome.choices.map(next => next.state.player)).toEqual([1, 0]);
    });

    // WPA 6.7: the called ball in the called pocket continues, other balls stay down
    it('the called shot continues', () => {
        const { cue, n, ruleset, context, start } = table(WPA_TEN_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(1), n(5)], pocket: 2, call: { ball: n(1), pocket: 2 } }), context);

        expect(outcome.message).toBeNull();
        expect(outcome.choices[0].state).toMatchObject({ player: 0, ballOn: 2 });
        expect(outcome.ballsToRespot.length).toBe(0);
    });

    // WPA 6.7, 6.8: the 10 wins only as the last ball; pocketed earlier it is spotted (no early ten)
    it('an early 10 is spotted', () => {
        const { cue, n, ruleset, context, start } = table(WPA_TEN_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(10)], pocket: 1, call: { ball: n(10), pocket: 1 } }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot).toEqual([n(10)]);
        expect(outcome.choices[0].state.player).toBe(0);
    });

    // WPA 6.7: the 10 as the only ball left, on a called shot, wins
    it('the 10 as the last ball wins', () => {
        const { cue, n, ruleset, context, start } = table(WPA_TEN_BALL);
        [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach(ballNumber => n(ballNumber).setPotted());
        const outcome = ruleset.evaluate(afterBreak(start, 10), play(cue, { first: n(10), potted: [n(10)], pocket: 4, call: { ball: n(10), pocket: 4 } }), context);

        expect(outcome.winner).toBe(0);
    });

    // WPA 6.5, 6.8: the break is not called; the 10 pocketed on the break is spotted
    it('the 10 on the break is spotted', () => {
        const { cue, n, ruleset, context, start } = table(WPA_TEN_BALL);
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), potted: [n(10)] }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot.length).toBe(1);
        expect(outcome.choices[0].state).toMatchObject({ player: 0, pushOutAllowed: true });
    });

    // option: early ten - the 10 on a called shot wins at any time
    it('with the early ten option the called 10 wins at once', () => {
        const { cue, n, ruleset, context, start } = table(TEN_BALL_EARLY_TEN);
        expect(ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(10)], pocket: 1, call: { ball: n(10), pocket: 1 } }), context).winner).toBe(0);
    });
});
