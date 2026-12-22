import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import { BANK_POOL_SHORT, ONE_POCKET, SnookrPointsRuleset, straightPool } from './SnookrPointsRuleset';
import type { PointsOptions, PointsState } from './SnookrPointsRuleset';
import { poolBalls, poolShot, poolTable } from './testing';

function table(options: PointsOptions, count = 15, railsNextTo: Record<number, number[]> = {}) {
    const setup = poolBalls(count, 150);
    const ruleset = new SnookrPointsRuleset(options, { numberOf: setup.numberOf, table: poolTable(railsNextTo) });
    return { ...setup, ruleset, start: ruleset.startFrame(0) };
}

function playing(state: PointsState, changes: Partial<PointsState> = {}): PointsState {
    return { ...state, isBreak: false, inHand: null, ...changes };
}

const play = poolShot;

// WPA 7.5 (14.1: the ball and the pocket or "safety"), 13.3, 13.5 (bank: the ball, the rails and the pocket, the
// break is not called), 12.3 (one-pocket: the breaker chooses one of the foot pockets, then nothing is called)
it('what is called in each game', () => {
    const straight = table(straightPool());
    expect(straight.ruleset.callOptions(straight.start)).toEqual({ pocket: true, safety: true });
    const bank = table(BANK_POOL_SHORT, 9);
    expect(bank.ruleset.callOptions(bank.start)).toBeNull();
    expect(bank.ruleset.callOptions(playing(bank.start))).toEqual({ pocket: true, safety: false, rails: true });
    const onePocket = table(ONE_POCKET);
    expect(onePocket.ruleset.callOptions(onePocket.start)).toEqual({ pocket: false, safety: false, pocketChoice: [4, 5] });
    expect(onePocket.ruleset.callOptions(playing(onePocket.start, { pockets: [4, 5] }))).toBeNull();
});

// WPA 3.14: exceeding the time limit is a standard foul of the game - 7.9 (14.1: one point, the cue ball stays),
// 13.6 (bank: one point, a scored ball spotted or owed)
it('the shot clock runs out: the standard foul of the game', () => {
    const straight = table(straightPool());
    const straightOutcome = straight.ruleset.timeFoul(playing(straight.start), straight.context);
    expect(straightOutcome.points).toEqual([-1, 0]);
    expect(straightOutcome.question?.title).toBe('Faul: Czas na uderzenie minął');
    expect(straightOutcome.choices[0]).toMatchObject({ cueBallInHand: false, state: { player: 1, fouls: [1, 0] } });

    const bank = table(BANK_POOL_SHORT, 9);
    const bankOutcome = bank.ruleset.timeFoul(playing(bank.start), bank.context);
    expect(bankOutcome.points).toEqual([-1, 0]);
    expect(bankOutcome.choices[0].state).toMatchObject({ player: 1, owed: [1, 0] });
});

describe('14.1 continuous (WPA 7)', () => {
    // WPA 7.3(b), 7.10: without a called ball the cue ball and two object balls must reach a rail - else -2 and a choice
    it('a breaking foul costs two points, the opponent accepts or has the breaker break again', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        expect(ruleset.cueBallZone(start)).toBe('kitchen');

        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), rails: [n(1), n(2)] }), context);

        expect(outcome.points).toEqual([-2, 0]);
        expect(outcome.question?.title).toBe('Faul na rozbiciu: −2 · decyduje Ola');
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack, next.state.isBreak])).toEqual([[1, false, false], [0, true, true]]);
    });

    // WPA 7.3(b): the cue ball and two object balls to a rail - a legal safety break, the turn passes
    it('a legal opening break', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), rails: [n(1), n(2), cue] }), context);

        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.question).toBeNull();
        expect(outcome.choices[0].state).toMatchObject({ player: 1, isBreak: false });
    });

    // WPA 7.6: a ball pocketed on the break without a call is spotted
    it('a ball pocketed on the break without a call is spotted', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), potted: [n(3)], rails: [n(1), n(2), cue] }), context);

        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.ballsToRespot.map(spotted => spotted)).toEqual([n(3)]);
        expect(outcome.choices[0].state.player).toBe(1);
    });

    // WPA 7.7: the called ball scores one point and every other ball pocketed with it one more
    it('the called ball and the extra balls score', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        const outcome = ruleset.evaluate(playing(start), play(cue, { first: n(4), potted: [n(4), n(9)], pocket: 2, call: { ball: n(4), pocket: 2 } }), context);

        expect(outcome.points).toEqual([2, 0]);
        expect(outcome.ballsToRespot.count()).toBe(0);
        expect(outcome.choices[0].state.player).toBe(0);
    });

    // WPA 7.5, 7.6: on a safety the turn passes and the pocketed balls are spotted
    it('a safety: the turn passes, the balls are spotted', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        const outcome = ruleset.evaluate(playing(start), play(cue, { first: n(4), potted: [n(4)], call: { safety: true } }), context);

        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.ballsToRespot.count()).toBe(1);
        expect(outcome.choices[0].state.player).toBe(1);
    });

    // WPA 7.9, 3.3: a standard foul costs a point, the cue ball stays where it is
    it('no rail after contact: -1, the cue ball stays', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        const outcome = ruleset.evaluate(playing(start), play(cue, { first: n(4) }), context);

        expect(outcome.points).toEqual([-1, 0]);
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: false, state: { player: 1, inHand: null, fouls: [1, 0] } });
    });

    // WPA 7.9, 3.1: after a scratch the cue ball is in hand above the head string
    it('a scratch: -1, the cue ball in hand in the kitchen', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        const outcome = ruleset.evaluate(playing(start), play(cue, { first: n(4), potted: [cue] }), context);

        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { inHand: 'kitchen' } });
    });

    // WPA 7.11: the third foul in a row costs one point and fifteen more, all balls are re-racked, the offender breaks
    it('three fouls in a row: -16 and a new opening break', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        const outcome = ruleset.evaluate(playing(start, { fouls: [2, 0] }), play(cue, { first: n(4) }), context);

        expect(outcome.points).toEqual([-16, 0]);
        expect(outcome.choices[0]).toMatchObject({ rerack: true, state: { player: 0, isBreak: true, fouls: [0, 0] } });
    });

    // WPA 7.4: after fourteen balls the potted balls are racked again and the shooter continues
    it('the fourteenth ball: the rack is formed again', () => {
        const { cue, n, ruleset, context, start } = table(straightPool());
        Array.from({ length: 13 }, (_, index) => n(index + 1).setPotted());
        const outcome = ruleset.evaluate(playing(start), play(cue, { first: n(14), potted: [n(14)] }), context);

        expect(outcome.choices[0]).toMatchObject({ rerackPotted: true, state: { player: 0 } });
    });

    // WPA 7.4: the player reaching the required score wins
    it('reaching the target wins', () => {
        const { cue, n, ruleset, context, start } = table(straightPool(50));
        context.scores = [49, 10];
        expect(ruleset.evaluate(playing(start), play(cue, { first: n(4), potted: [n(4)] }), context).winner).toBe(0);
    });
});

describe('bank pool (WPA 13)', () => {
    // WPA 13.3: an illegal break - the opponent takes the balls or has the breaker break again
    it('an illegal break', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9);
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), rails: [n(1)] }), context);

        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack])).toEqual([[1, false], [0, true]]);
    });

    // WPA 13.3, 13.6, 13.7: a pot on a legal break continues; the ball does not count and is spotted after the turn
    it('a pot on the break continues and is spotted at the end of the turn', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9);
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), potted: [n(5)] }), context);

        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.ballsToRespot.count()).toBe(0);
        expect(outcome.choices[0].state).toMatchObject({ player: 0, pendingSpot: [n(5)] });

        const next = ruleset.evaluate(outcome.choices[0].state, play(cue, { first: n(2), rails: [n(2)] }), context);
        expect(next.ballsToRespot.map(spotted => spotted)).toEqual([n(5)]);
        expect(next.choices[0].state).toMatchObject({ player: 1, pendingSpot: [] });
    });

    // WPA 13.5, 13.6: the called ball off the called rail into the called pocket scores a point
    it('a valid bank scores', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9);
        const outcome = ruleset.evaluate(playing(start), play(cue, { first: n(3), rails: [[n(3), 3]], potted: [n(3)], pocket: 1, call: { ball: n(3), pocket: 1, rails: [3] } }), context);

        expect(outcome.points).toEqual([1, 0]);
        expect(outcome.choices[0].state).toMatchObject({ player: 0, held: [[n(3)], []] });
    });

    // WPA 13.5: the ball must not go straight in, must hit only the called rails, and not touch another ball
    it('a ball potted without a valid bank does not score', () => {
        const straightIn = table(BANK_POOL_SHORT, 9);
        const direct = straightIn.ruleset.evaluate(playing(straightIn.start), play(straightIn.cue, { first: straightIn.n(3), rails: [straightIn.n(3)], potted: [straightIn.n(3)], pocket: 1, call: { ball: straightIn.n(3), pocket: 1, rails: [3] } }), straightIn.context);
        expect(direct.points).toEqual([0, 0]);
        expect(direct.choices[0].state.player).toBe(1);
        expect(direct.ballsToRespot.count()).toBe(1);

        const kissed = table(BANK_POOL_SHORT, 9);
        const kiss = kissed.ruleset.evaluate(playing(kissed.start), play(kissed.cue, { first: kissed.n(3), contacts: [[kissed.n(3), kissed.n(4)]], rails: [[kissed.n(3), 3]], potted: [kissed.n(3)], pocket: 1 }), kissed.context);
        expect(kiss.points).toEqual([0, 0]);

        const railFirst = table(BANK_POOL_SHORT, 9);
        const cueRail = railFirst.ruleset.evaluate(playing(railFirst.start), play(railFirst.cue, { railsBefore: [2], first: railFirst.n(3), rails: [[railFirst.n(3), 3]], potted: [railFirst.n(3)], pocket: 1 }), railFirst.context);
        expect(cueRail.points).toEqual([0, 0]);
    });

    // WPA 13.5: rails next to the pocket touched as the ball drops do not count
    it('the jaw rails as the ball drops do not count', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9, { 1: [4, 5] });
        const outcome = ruleset.evaluate(playing(start), play(cue, { first: n(3), rails: [[n(3), 3], [n(3), 5]], potted: [n(3)], pocket: 1, call: { ball: n(3), pocket: 1, rails: [3] } }), context);

        expect(outcome.points).toEqual([1, 0]);
    });

    // WPA 13.6, 13.9: a foul costs a point - a scored ball is spotted, or the ball is owed
    it('a foul: a scored ball goes back, or a ball is owed', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9);
        n(7).setPotted();
        const holding = playing(start, { held: [[n(7)], []] });
        const paid = ruleset.evaluate(holding, play(cue, { first: n(2), potted: [cue] }), context);
        expect(paid.points).toEqual([-1, 0]);
        expect(paid.ballsToRespot.map(spotted => spotted)).toContain(n(7));
        expect(paid.choices[0].state).toMatchObject({ held: [[], []], owed: [0, 0], inHand: 'kitchen' });

        const owing = table(BANK_POOL_SHORT, 9);
        const owed = owing.ruleset.evaluate(playing(owing.start), play(owing.cue, { first: owing.n(2) }), owing.context);
        expect(owed.choices[0].state.owed).toEqual([1, 0]);
        expect(owing.ruleset.getNotes(owed.choices[0].state, owing.context, 'aiming')[0]).toContainEqual({ text: 'Bile do oddania:', value: 1, tone: 'warning' });
    });

    // WPA 13.6: a ball scored while owing cancels the owed ball and is spotted
    it('a bank while owing pays the debt', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9);
        const outcome = ruleset.evaluate(playing(start, { owed: [1, 0] }), play(cue, { first: n(3), rails: [[n(3), 3]], potted: [n(3)], pocket: 1 }), context);

        expect(outcome.points).toEqual([1, 0]);
        expect(outcome.choices[0].state).toMatchObject({ owed: [0, 0], held: [[], []], pendingSpot: [n(3)] });
    });

    // WPA 13.10: three fouls in a row lose the rack
    it('three fouls lose the rack', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9);
        expect(ruleset.evaluate(playing(start, { fouls: [2, 0] }), play(cue, { first: n(2) }), context).winner).toBe(1);
    });

    // WPA 13.2: the short rack is won with five banks
    it('the fifth bank wins the short rack', () => {
        const { cue, n, ruleset, context, start } = table(BANK_POOL_SHORT, 9);
        context.scores = [4, 0];
        expect(ruleset.evaluate(playing(start), play(cue, { first: n(3), rails: [[n(3), 3]], potted: [n(3)], pocket: 1 }), context).winner).toBe(0);
    });
});

describe('one-pocket (WPA 12)', () => {
    // WPA 12.3: without a chosen pocket the breaker gets the foot pocket on the other side than the cue ball
    it('the pockets: the other side than the cue ball on the break', () => {
        const { cue, n, ruleset, context, start } = table(ONE_POCKET);
        cue.setPosition(Point.create(30, 20));
        const shotData = play(cue, { first: n(1), rails: [n(1)] });
        shotData.getLog().track(context.balls);
        const outcome = ruleset.evaluate(start, shotData, context);

        // the cue ball on the left: the breaker gets the right foot pocket (5)
        expect(outcome.choices[0].state.pockets).toEqual([5, 4]);
    });

    // WPA 12.3: the breaker chooses the pocket
    it('the breaker may choose the pocket', () => {
        const { cue, n, ruleset, context, start } = table(ONE_POCKET);
        const outcome = ruleset.evaluate(start, play(cue, { first: n(1), rails: [n(1)], call: { pocket: 4 } }), context);

        expect(outcome.choices[0].state.pockets).toEqual([4, 5]);
    });

    // WPA 12.4, 12.5, 12.6: a ball in the own pocket scores and continues; in the opponent's pocket it counts for
    // the opponent; in another pocket it is spotted
    it('scoring by pockets', () => {
        const { cue, n, ruleset, context, start } = table(ONE_POCKET);
        const state = playing(start, { pockets: [4, 5] });
        const pockets = new Map([[n(1), 4], [n(2), 5], [n(3), 0]]);
        const outcome = ruleset.evaluate(state, play(cue, { first: n(1), potted: [n(1), n(2), n(3)], pocket: pockets }), context);

        expect(outcome.points).toEqual([1, 1]);
        expect(outcome.choices[0].state).toMatchObject({ player: 0, held: [[n(1)], [n(2)]], pendingSpot: [n(3)] });
    });

    // WPA 12.4: no ball in the own pocket - the turn passes, the balls to spot are spotted
    it('no ball in the own pocket: the turn passes', () => {
        const { cue, n, ruleset, context, start } = table(ONE_POCKET);
        const outcome = ruleset.evaluate(playing(start, { pockets: [4, 5] }), play(cue, { first: n(1), potted: [n(3)], pocket: 1 }), context);

        expect(outcome.choices[0].state.player).toBe(1);
        expect(outcome.ballsToRespot.map(spotted => spotted)).toEqual([n(3)]);
    });

    // WPA 12.5: on a foul a ball in the opponent's pocket counts for the opponent, unless the only foul is the scratch
    it("a foul: the opponent's pocket counts, except with only a scratch", () => {
        const noRail = table(ONE_POCKET);
        // a ball potted in the own pocket on a foul is spotted; here the foul is no rail - nothing potted in the own pocket
        const scratch = noRail.ruleset.evaluate(playing(noRail.start, { pockets: [4, 5] }), play(noRail.cue, { first: noRail.n(1), potted: [noRail.n(2), noRail.cue], pocket: 5 }), noRail.context);
        expect(scratch.points).toEqual([-1, 0]);
        expect(scratch.ballsToRespot.map(spotted => spotted)).toContain(noRail.n(2));

        const missed = table(ONE_POCKET);
        const pockets = new Map([[missed.n(2), 5], [missed.cue, 1]]);
        const both = missed.ruleset.evaluate(playing(missed.start, { pockets: [4, 5] }), play(missed.cue, { potted: [missed.n(2), missed.cue], pocket: pockets }), missed.context);
        // no ball hit and a scratch: the ball in the opponent's pocket counts for the opponent
        expect(both.points).toEqual([-1, 1]);
    });

    // WPA 12.11: if the shooter scores both winning balls, the shooter wins
    it('a simultaneous win goes to the shooter', () => {
        const { cue, n, ruleset, context, start } = table(ONE_POCKET);
        context.scores = [7, 7];
        const pockets = new Map([[n(1), 4], [n(2), 5]]);
        expect(ruleset.evaluate(playing(start, { pockets: [4, 5] }), play(cue, { first: n(1), potted: [n(1), n(2)], pocket: pockets }), context).winner).toBe(0);
    });

    // WPA 12.1: the first to eight balls wins; the opponent may reach it with a ball in their pocket
    it("the opponent's eighth ball", () => {
        const { cue, n, ruleset, context, start } = table(ONE_POCKET);
        context.scores = [2, 7];
        expect(ruleset.evaluate(playing(start, { pockets: [4, 5] }), play(cue, { first: n(1), potted: [n(2)], pocket: 5 }), context).winner).toBe(1);
    });

    // WPA 12.9: three fouls in a row lose the rack
    it('three fouls lose the rack', () => {
        const { cue, n, ruleset, context, start } = table(ONE_POCKET);
        expect(ruleset.evaluate(playing(start, { pockets: [4, 5], fouls: [2, 0] }), play(cue, { first: n(1) }), context).winner).toBe(1);
    });
});
