import { describe, expect, it } from 'vitest';
import type { Ball } from './ball';
import { messageDecider } from './decider';
import type { RulesMessage } from './messages';
import { EightBallRuleset, WPA_EIGHT_BALL } from './pool/EightBallRuleset';
import { RotationRuleset, WPA_NINE_BALL, WPA_TEN_BALL } from './pool/RotationRuleset';
import type { RotationOptions } from './pool/RotationRuleset';
import type { ShotOutcome } from './Ruleset';
import { RuleExpectingRed } from './snooker/RuleExpectingRed';
import { SnookerRuleset } from './snooker/SnookerRuleset';
import { ball, ballSet, poolBalls, poolShot, poolTable, shot } from './testing';

function decider(outcome: ShotOutcome<{ player: number }>): number | null {
    return outcome.message && messageDecider(outcome.message);
}

function rotation(options: RotationOptions) {
    const { cue, n, numberOf, context } = poolBalls(options.moneyBall, 150);
    const ruleset = new RotationRuleset(options, { numberOf, table: poolTable() });
    const start = ruleset.startFrame(0, context.balls);
    return { cue, n, ruleset, context, afterBreak: { ...start, isBreak: false, inHand: null, ballOn: 1 } };
}

describe('who answers the message of the rules', () => {
    // WPBSA Section 3 Rule 10(h)(ii): after a foul the incoming player plays or asks the offender to play again
    it('snooker: the incoming player decides after a foul', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 50, 0);
        const blue = ball('blue', 0, 50);
        const balls = ballSet(white, red, blue);
        const outcome = new SnookerRuleset().evaluate({ player: 0, rule: new RuleExpectingRed(0), missCount: 0 }, shot({ firstTouched: blue }), { balls, cueBall: white, scores: [0, 0] });

        expect(outcome.choices.length).toBeGreaterThan(1);
        expect(decider(outcome)).toBe(1);
    });

    // WPA 4.3(d): after an illegal break the incoming player accepts the table or has it re-racked
    it('8-ball: the incoming player decides after an illegal break', () => {
        const { cue, n, numberOf, context } = poolBalls(15);
        const ruleset = new EightBallRuleset(WPA_EIGHT_BALL, { numberOf, table: poolTable() });
        const outcome = ruleset.evaluate(ruleset.startFrame(0), poolShot(cue, { first: n(1), rails: [n(1), n(2), n(3)] }), context);

        expect(decider(outcome)).toBe(1);
    });

    // WPA 4.3(h): a scratch on a legal break - the cue ball in hand behind the head string, nothing to choose
    it('8-ball: a scratch on the break is only a message', () => {
        const { cue, n, numberOf, context } = poolBalls(15);
        const ruleset = new EightBallRuleset(WPA_EIGHT_BALL, { numberOf, table: poolTable() });
        const outcome = ruleset.evaluate(ruleset.startFrame(0), poolShot(cue, { first: n(1), potted: [n(2), cue] }), context);

        expect(outcome.choices).toHaveLength(1);
        expect(decider(outcome)).toBeNull();
    });

    // WPA 5.4: after a push out the other player chooses who shoots
    it('9-ball: the other player decides after a push out', () => {
        const { cue, n, ruleset, context, afterBreak } = rotation(WPA_NINE_BALL);
        const outcome = ruleset.evaluate({ ...afterBreak, player: 1, pushOutAllowed: true }, poolShot(cue, { first: n(5), call: { pushOut: true } }), context);

        expect(decider(outcome)).toBe(0);
    });

    // WPA 6.6: a ball pocketed without making the called shot - the other player chooses who shoots
    it('10-ball: the other player decides after a pot that was not called', () => {
        const { cue, n, ruleset, context, afterBreak } = rotation(WPA_TEN_BALL);
        const outcome = ruleset.evaluate(afterBreak, poolShot(cue, { first: n(1), potted: [n(4)], call: { ball: n(1), pocket: 2 } }), context);

        expect(decider(outcome)).toBe(1);
    });

    // Old EPA 4(E): balls of both groups potted - the player chooses the group
    it('English pool: the player at the table chooses the group', () => {
        expect(messageDecider({ kind: 'chooseGroup', player: 1 })).toBe(1);
    });

    it('the messages with one way to go on have nobody to decide', () => {
        const black = {} as Ball;
        const messages: RulesMessage[] = [
            // Snooker Shootout R1, R14
            { kind: 'timeUp', scores: [20, 10], winner: 0 },
            { kind: 'blueDecider', after: 'timeUp', score: 10, starter: 1 },
            { kind: 'deciderAttempt', player: 0, potted: false, pots: [0, 0], winner: null, next: 1 },
            // WPBSA Section 3 Rule 4(b)
            { kind: 'respottedBlack', score: 40, starter: 0 },
            // Old EPA 4, 4(D)
            { kind: 'breakFoulRerack', breaker: 1, shortfall: { unit: 'rails', reached: 2, required: 4 } },
            { kind: 'eightOnBreakRerack', breaker: 0 },
            // Snooker Shootout R15: the foul gives the cue ball in hand anywhere, the incoming player does not choose
            { kind: 'snookerFoul', offender: 0, fouls: [{ kind: 'wrongBallFirst', hit: black }], penalty: 7, decides: false, inHandAnywhere: true, missWarning: false },
            { kind: 'poolFoul', offender: 1, foul: { kind: 'time' }, decides: null },
        ];

        expect(messages.map(messageDecider)).toEqual(messages.map(() => null));
    });
});
