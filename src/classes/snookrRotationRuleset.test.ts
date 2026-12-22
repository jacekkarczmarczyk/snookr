import { describe, expect, it } from 'vitest';
import type { SnookrBall } from './SnookrBall';
import { SnookrRotationRuleset, TEN_BALL_EARLY_TEN, WPA_NINE_BALL, WPA_TEN_BALL } from './SnookrRotationRuleset';
import type { RotationOptions, RotationState } from './SnookrRotationRuleset';
import type { RulesContext } from './SnookrRuleset';
import type { ShotCall } from './SnookrShotData';
import { ball, ballSet, shot } from './testing';

function table(options: RotationOptions) {
    const cue = ball('white', 50, 20);
    const balls = Array.from({ length: options.moneyBall }, (_, index) => ball('red', 5 + 6 * index, 150));
    const numbers = new Map<SnookrBall, number>(balls.map((objectBall, index) => [objectBall, index + 1]));
    const ruleset = new SnookrRotationRuleset(options, {
        numberOf: objectBall => numbers.get(objectBall) ?? 0,
        table: { along: point => point.getY(), length: 200 },
    });
    const n = (ballNumber: number): SnookrBall => balls[ballNumber - 1];
    const context: RulesContext = { balls: ballSet(cue, ...balls), cueBall: cue, scores: [0, 0], names: ['Ala', 'Ola'] };
    const start = ruleset.startFrame(0, context.balls);
    return { cue, n, ruleset, context, start };
}

interface PoolShot {
    first?: SnookrBall | null;
    potted?: SnookrBall[];
    rails?: SnookrBall[];
    call?: ShotCall;
    pocket?: number;
}

function play(cue: SnookrBall, { first = null, potted = [], rails = [], call, pocket = 0 }: PoolShot) {
    const shotData = shot({ firstTouched: first, potted });
    const at = cue.getPosition();
    shotData.getLog().add([
        ...(first ? [{ type: 'balls' as const, ball1: cue, ball2: first, position1: at, position2: at }] : []),
        ...rails.map(railBall => ({ type: 'cushion' as const, ball: railBall, element: 0, position: at })),
        ...potted.map(pottedBall => ({ type: 'pot' as const, ball: pottedBall, pot: pocket })),
    ]);
    shotData.setCall(call ?? null);
    return shotData;
}

function afterBreak(state: RotationState, ballOn = 1): RotationState {
    return { ...state, isBreak: false, inHand: null, ballOn };
}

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

        expect(outcome.question?.title).toBe('Faul: Do band doszło 3 z 4 wymaganych bil');
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'anywhere', fouls: [1, 0] } });
    });

    // WPA 5.4: after a legal break the next shot may be a push out
    it('a legal break allows a push out on the next shot', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), rails: [n(1), n(2), n(3), n(4)] }), context);
        const next = outcome.choices[0].state;

        expect(next).toMatchObject({ player: 1, pushOutAllowed: true, isBreak: false });
        expect(ruleset.getNotes(next, context, 'aiming')[1]).toContainEqual({ text: 'Można zagrać push out', tone: 'good' });
    });

    // WPA 5.4: on a push out 3.2 and 3.3 are suspended; the other player chooses who shoots
    it('a push out: no wrong ball, no rail; the other player chooses', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const state: RotationState = { ...afterBreak(start), player: 1, pushOutAllowed: true };
        const outcome = ruleset.evaluate(state, play(cue, { first: n(5), call: { pushOut: true } }), context);

        expect(outcome.question?.title).toBe('Push out · decyduje Ala');
        expect(outcome.choices.map(next => [next.state.player, next.state.pushOutAllowed])).toEqual([[0, false], [1, false]]);
    });

    // WPA 5.4: the push out is only for the shot right after the break
    it('a push out later is a normal shot', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(5), call: { pushOut: true } }), context);

        expect(outcome.question?.title).toBe('Faul: Pierwsza trafiona bila: 5, a nie 1');
    });

    // WPA 5.6: the 9 pocketed on a push out is spotted
    it('the 9 on a push out is spotted', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate({ ...afterBreak(start), pushOutAllowed: true }, play(cue, { first: n(4), potted: [n(9)], call: { pushOut: true } }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot.map(respotted => respotted)).toEqual([n(9)]);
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
        expect(ruleset.evaluate(start, play(cue, { first: n(1), potted: [n(9)] }), context).winner).toBe(0);
    });

    // WPA 3.2, 5.6, 5.7: the 9 pocketed on a foul is spotted, the cue ball in hand
    it('the 9 on a foul is spotted', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(3), potted: [n(9)] }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot.count()).toBe(1);
        expect(outcome.choices[0].state).toMatchObject({ player: 1, inHand: 'anywhere', ballOn: 1 });
    });

    // WPA 3.3: no pot and no rail after the contact is a foul
    it('no rail after contact is a foul', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        expect(ruleset.evaluate(afterBreak(start), play(cue, { first: n(1) }), context).question?.title).toBe('Faul: Po trafieniu żadna bila nie dotknęła bandy');
        expect(ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), rails: [n(1)] }), context).question).toBeNull();
    });

    // WPA 3.13, 5.8: three fouls in a row lose the rack; the player on two fouls is warned
    it('three fouls in a row lose the rack', () => {
        const { cue, n, ruleset, context, start } = table(WPA_NINE_BALL);
        const two: RotationState = { ...afterBreak(start), fouls: [2, 0] };

        expect(ruleset.getNotes(two, context, 'aiming')[0]).toContainEqual({ text: 'Dwa faule z rzędu', tone: 'warning' });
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

        expect(outcome.question?.title).toBe('Bila wbita bez zapowiedzi · decyduje Ola');
        expect(outcome.choices.map(next => next.state.player)).toEqual([1, 0]);
    });

    // WPA 6.7: the called ball in the called pocket continues, other balls stay down
    it('the called shot continues', () => {
        const { cue, n, ruleset, context, start } = table(WPA_TEN_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(1), n(5)], pocket: 2, call: { ball: n(1), pocket: 2 } }), context);

        expect(outcome.question).toBeNull();
        expect(outcome.choices[0].state).toMatchObject({ player: 0, ballOn: 2 });
        expect(outcome.ballsToRespot.count()).toBe(0);
    });

    // WPA 6.7, 6.8: the 10 wins only as the last ball; pocketed earlier it is spotted (no early ten)
    it('an early 10 is spotted', () => {
        const { cue, n, ruleset, context, start } = table(WPA_TEN_BALL);
        const outcome = ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(10)], pocket: 1, call: { ball: n(10), pocket: 1 } }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.ballsToRespot.map(respotted => respotted)).toEqual([n(10)]);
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
        expect(outcome.ballsToRespot.count()).toBe(1);
        expect(outcome.choices[0].state).toMatchObject({ player: 0, pushOutAllowed: true });
    });

    // option: early ten - the 10 on a called shot wins at any time
    it('with the early ten option the called 10 wins at once', () => {
        const { cue, n, ruleset, context, start } = table(TEN_BALL_EARLY_TEN);
        expect(ruleset.evaluate(afterBreak(start), play(cue, { first: n(1), potted: [n(10)], pocket: 1, call: { ball: n(10), pocket: 1 } }), context).winner).toBe(0);
    });
});
