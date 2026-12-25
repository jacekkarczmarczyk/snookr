import { describe, expect, it } from 'vitest';
import { BLACKBALL, EASY_BREAK_HEYBALL, ENGLISH_EIGHT_BALL, EightBallRuleset, IHPA_HEYBALL, WEPF_EIGHT_BALL, WPA_EIGHT_BALL } from './EightBallRuleset';
import type { EightBallOptions, EightBallState } from './EightBallRuleset';
import { poolBalls, poolShot, poolTable, position } from '../testing';
import type { TestBall } from '../testing';

/**
 * A table 100 x 200, the head cushion (breaking end) at y = 0, the centre line at y = 100. The object balls stand
 * at y = 50 (before the centre line) unless a test moves them.
 */
function table(options: EightBallOptions) {
    const { cue, n, context } = poolBalls(15);
    const ruleset = new EightBallRuleset(options, { table: poolTable() });
    return { cue, n, ruleset, context };
}

const play = poolShot;

/** State after the break, table open, player 0 at the table */
function open(state: EightBallState): EightBallState {
    return { ...state, isBreak: false, inHand: null };
}

function withGroups(state: EightBallState, group0: 'low' | 'high'): EightBallState {
    return { ...open(state), groups: { 0: group0, 1: group0 === 'low' ? 'high' : 'low' } };
}

describe('8-ball WPA', () => {
    // WPA 4.6: the ball and the pocket are called, or "safety"; the break is not called. WEPF and Old EPA: no calls
    it('calls: the ball and the pocket or a safety after the break', () => {
        const { ruleset } = table(WPA_EIGHT_BALL);
        expect(ruleset.callOptions(ruleset.startFrame(0))).toBeNull();
        expect(ruleset.callOptions(open(ruleset.startFrame(0)))).toEqual({ pocket: true, safety: true });
        const english = table(ENGLISH_EIGHT_BALL).ruleset;
        expect(english.callOptions(open(english.startFrame(0)))).toBeNull();
    });

    // WPA 4.3(d): no pot and fewer than four object balls to the rails - accept, re-rack and break, or re-break
    it('an illegal break gives the incoming player three options', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), rails: [n(1), n(2), n(3)] }), context);

        expect(outcome.message).toEqual({ kind: 'illegalBreak', decides: 1, shortfall: { unit: 'rails', reached: 3, required: 4 } });
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack])).toEqual([[1, false], [1, true], [0, true]]);
        expect(outcome.choices[1].state.isBreak).toBe(true);
    });

    // WPA 4.3(d), 2.7: four object balls to the rails (a pocketed ball counts as driven) make a legal break
    it('four balls to the rails without a pot: the incoming player plays on an open table', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), rails: [n(1), n(2), n(3), n(4)] }), context);

        expect(outcome.message).toBeNull();
        expect(outcome.choices[0].state).toMatchObject({ player: 1, isBreak: false, groups: null, inHand: null });
    });

    // WPA 4.3(c): a ball potted on a legal break - the breaker continues, the table stays open
    it('a pot on the break continues, the table stays open', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(3), n(10)] }), context);

        expect(outcome.choices[0].state).toMatchObject({ player: 0, groups: null });
    });

    // WPA 4.3(e): the 8 on a legal break - the breaker has it spotted and continues, or re-breaks
    it('the 8 on the break: spot it and continue, or re-break', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(8)] }), context);

        expect(outcome.ballsToRespot).toEqual([n(8)]);
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack])).toEqual([[0, false], [0, true]]);
        expect(outcome.winner).toBeNull();
    });

    // WPA 4.3(f): the 8 and a scratch on the break - the incoming player spots the 8 and plays from the kitchen, or re-breaks
    it('the 8 with a scratch on the break', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(8), cue] }), context);

        expect(outcome.choices.map(next => [next.state.player, next.state.inHand, !!next.rerack])).toEqual([[1, 'kitchen', false], [1, 'kitchen', true]]);
        expect(outcome.ballsToRespot.length).toBe(1);
    });

    // WPA 4.3(a), 4.3(h): break from the kitchen; a scratch on a legal break gives the cue ball in hand behind the head string
    it('a scratch on a legal break: the cue ball in hand in the kitchen', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        expect(ruleset.cueBallZone(ruleset.startFrame(0))).toBe('kitchen');

        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2), cue] }), context);

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'cueBallPotted', onBreak: true }, decides: null });
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'kitchen' } });
    });

    // WPA 4.4: on an open table the legally pocketed called ball decides the groups
    it('the called ball potted on an open table decides the groups', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const state = open(ruleset.startFrame(0));
        const outcome = ruleset.evaluate(state, play(cue, { first: n(12), potted: [n(12), n(3)], call: { ball: n(12), pocket: 0 } }), context);

        expect(outcome.choices[0].state).toMatchObject({ player: 0, groups: { 0: 'high', 1: 'low' } });
    });

    // WPA 4.4: without the called ball pocketed legally the table remains open and the turn passes; WPA 4.6: so it does
    // after a safety
    it('a ball potted on a safety or in an uncalled pocket leaves the table open', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const state = open(ruleset.startFrame(0));

        [{ safety: true }, { ball: n(12), pocket: 5 }].forEach((call) => {
            const outcome = ruleset.evaluate(state, play(cue, { first: n(12), potted: [n(12)], pocket: 3, call }), context);
            expect(outcome.message).toBeNull();
            expect(outcome.choices[0].state).toMatchObject({ player: 1, groups: null, inHand: null });
        });
        // no call: the pot counts as obvious (WPA 1.7)
        expect(ruleset.evaluate(state, play(cue, { first: n(12), potted: [n(12)] }), context).choices[0].state).toMatchObject({ player: 0, groups: { 0: 'high', 1: 'low' } });
    });

    // WPA 4.4: the 8 is not a ball on of the open table
    it('hitting the 8 first on an open table is a foul', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(open(ruleset.startFrame(0)), play(cue, { first: n(8), rails: [n(8)] }), context);

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'wrongBallFirst', hit: n(8) }, decides: null });
    });

    // WPA 3.3, 4.9: no ball to a rail after the contact is a foul; the cue ball in hand anywhere
    it('no rail after contact is a foul, the cue ball in hand anywhere', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2) }), context);

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'noRailAfterContact' }, decides: null });
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'anywhere' } });
    });

    // WPA 3.3: a pocketed ball replaces the rail after contact
    it('a pot needs no rail', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), potted: [n(2)] }), context);

        expect(outcome.message).toBeNull();
        expect(outcome.choices[0].state.player).toBe(0);
    });

    // WPA 3.7: shooting into a touching ball is a legal contact
    it('playing into a touching ball is not a foul', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), rails: [n(2)], pushed: n(2) }), context);

        expect(outcome.message).toBeNull();
    });

    // WPA 4.5, 4.6: the player goes on after pocketing the called ball; a safety or another ball ends the turn without a foul
    it('the called ball keeps the player at the table, a safety does not', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const state = withGroups(ruleset.startFrame(0), 'low');

        expect(ruleset.evaluate(state, play(cue, { first: n(2), potted: [n(2)], call: { ball: n(2), pocket: 0 } }), context).choices[0].state.player).toBe(0);
        expect(ruleset.evaluate(state, play(cue, { first: n(3), potted: [n(3)], call: { ball: n(2), pocket: 0 } }), context).choices[0].state.player).toBe(1);
        const safety = ruleset.evaluate(state, play(cue, { first: n(4), potted: [n(4)], call: { safety: true } }), context);
        expect(safety.message).toBeNull();
        expect(safety.choices[0].state.player).toBe(1);
    });

    // WPA 4.8: the 8 potted before the group is cleared, with a foul, or in an uncalled pocket loses the rack
    it('losing and winning on the 8', () => {
        const early = table(WPA_EIGHT_BALL);
        expect(early.ruleset.evaluate(withGroups(early.ruleset.startFrame(0), 'low'), play(early.cue, { first: early.n(2), potted: [early.n(8)] }), early.context).winner).toBe(1);

        const onEight = (setup: ReturnType<typeof table>): EightBallState => ({ ...withGroups(setup.ruleset.startFrame(0), 'low'), cleared: [true, false] });
        const scratch = table(WPA_EIGHT_BALL);
        expect(scratch.ruleset.evaluate(onEight(scratch), play(scratch.cue, { first: scratch.n(8), potted: [scratch.n(8), scratch.cue] }), scratch.context).winner).toBe(1);

        const wrongPocket = table(WPA_EIGHT_BALL);
        expect(wrongPocket.ruleset.evaluate(onEight(wrongPocket), play(wrongPocket.cue, { first: wrongPocket.n(8), potted: [wrongPocket.n(8)], pocket: 3, call: { ball: wrongPocket.n(8), pocket: 5 } }), wrongPocket.context).winner).toBe(1);

        const legal = table(WPA_EIGHT_BALL);
        expect(legal.ruleset.evaluate(onEight(legal), play(legal.cue, { first: legal.n(8), potted: [legal.n(8)], pocket: 5, call: { ball: legal.n(8), pocket: 5 } }), legal.context).winner).toBe(0);
    });

    // WPA 1.7: "safety" is called instead of a ball and a pocket, so the 8 falls in an uncalled pocket (WPA 4.8(c));
    // without a call the pot counts as obvious (WPA 1.7: indicated "if they are not obvious")
    it('the 8 potted on a called safety loses, without a call it wins', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const state: EightBallState = { ...withGroups(ruleset.startFrame(0), 'low'), cleared: [true, false] };

        expect(ruleset.evaluate(state, play(cue, { first: n(8), potted: [n(8)], call: { safety: true } }), context).winner).toBe(1);
        expect(ruleset.evaluate(state, play(cue, { first: n(8), potted: [n(8)] }), context).winner).toBe(0);
    });

    // WPA 4.8: when the group is cleared the 8 is the ball on
    it('potting the last ball of the group puts the player on the 8', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        [1, 2, 3, 4, 5, 6].forEach(ballNumber => n(ballNumber).setPotted());
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(7), potted: [n(7)] }), context);
        const next = outcome.choices[0].state;

        expect(next.cleared).toEqual([true, false]);
        expect(ruleset.isBallOn(next, n(8))).toBe(true);
        expect(ruleset.isBallOn(next, n(9))).toBe(false);
        expect(ruleset.getNotes(next, context, 'aiming')).toEqual([[{ kind: 'onTheEight' }], [{ kind: 'group', group: 'high' }]]);
    });
});

describe('8-ball WEPF International', () => {
    // WEPF 4e, 4f, 4g: break from baulk; fewer than three points re-racks, the opponent breaks or gives the break back
    it('a break below three points re-racks', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        expect(ruleset.cueBallZone(ruleset.startFrame(0))).toBe('baulk');

        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2)], rails: [n(3), n(4)] }), context);

        expect(outcome.message).toEqual({ kind: 'illegalBreak', decides: 1, shortfall: { unit: 'points', reached: 1, required: 3 } });
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack])).toEqual([[1, true], [0, true]]);
    });

    // WEPF 4f: a point for each potted ball and each ball wholly over the centre line
    it('two pots and a ball wholly over the centre line make a legal break', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        moveTo(n(9), 102);
        // the ball radius is 1: this one is only partly over the line
        moveTo(n(10), 100.5);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2), n(3)] }), context);

        expect(outcome.message).toBeNull();
        expect(outcome.choices[0].state).toMatchObject({ player: 0, groups: null });

        const short = table(WEPF_EIGHT_BALL);
        moveTo(short.n(9), 102);
        moveTo(short.n(10), 100.5);
        const shortOutcome = short.ruleset.evaluate(short.ruleset.startFrame(0), play(short.cue, { first: short.n(1), potted: [short.n(2)] }), short.context);
        expect(shortOutcome.message).toEqual({ kind: 'illegalBreak', decides: 1, shortfall: { unit: 'points', reached: 2, required: 3 } });
    });

    // WEPF 4h, 4i: the 8 potted on the break is spotted; as the only ball potted the turn passes, with others the breaker continues
    it('the 8 on the break is spotted', () => {
        const alone = table(WEPF_EIGHT_BALL);
        [9, 10].forEach(ballNumber => moveTo(alone.n(ballNumber), 150));
        const onlyEight = alone.ruleset.evaluate(alone.ruleset.startFrame(0), play(alone.cue, { first: alone.n(1), potted: [alone.n(8)] }), alone.context);
        expect(onlyEight.ballsToRespot).toEqual([alone.n(8)]);
        expect(onlyEight.choices[0].state.player).toBe(1);

        const withOthers = table(WEPF_EIGHT_BALL);
        moveTo(withOthers.n(9), 150);
        const more = withOthers.ruleset.evaluate(withOthers.ruleset.startFrame(0), play(withOthers.cue, { first: withOthers.n(1), potted: [withOthers.n(8), withOthers.n(2)] }), withOthers.context);
        expect(more.ballsToRespot.length).toBe(1);
        expect(more.choices[0].state).toMatchObject({ player: 0, groups: null });
    });

    // WEPF 4j(1): in-off on a legal break - loss of turn, the cue ball in hand in baulk
    it('in-off on a legal break: the cue ball in hand in baulk', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2), n(3), n(4), cue] }), context);

        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'baulk' } });
    });

    // WEPF 6a(4): one ball of each group potted - the player is on the group struck first
    it('balls of both groups: the group hit first', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.evaluate(open(ruleset.startFrame(0)), play(cue, { first: n(11), potted: [n(2), n(11)] }), context);

        expect(outcome.choices[0].state).toMatchObject({ player: 0, groups: { 0: 'high', 1: 'low' } });
    });

    // WEPF 6d: an opponent's ball potted without an own ball is a loss of turn, not a foul
    it("an opponent's ball alone: loss of turn", () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), potted: [n(12)] }), context);

        expect(outcome.message).toBeNull();
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: false, state: { player: 1 } });
    });

    // WEPF 6p(b): the cue ball reaching a cushion after the contact makes a legal shot
    it('the cue ball to a cushion is enough for a legal shot', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), rails: [cue] }), context);

        expect(outcome.message).toBeNull();
    });

    // WEPF 6o(1), 6e(14): the player must play away from a touching ball
    it('playing into a touching ball is a foul', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), rails: [n(2)], pushed: n(2) }), context);

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'pushedTouching', ball: n(2) }, decides: null });
        expect(outcome.choices[0].state.inHand).toBe('anywhere');
    });

    // WEPF 6o(4): touching a ball on counts as the initial contact; 6p: then a cushion or a pot is needed
    it('playing away from a touching ball on is a hit of it', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const state = withGroups(ruleset.startFrame(0), 'low');
        const foul = (spec: Parameters<typeof play>[1]) => ruleset.evaluate(state, play(cue, spec), context).message;

        expect(foul({ touching: [n(2)], railsBefore: [1] })).toBeNull();
        expect(foul({ touching: [n(2)], first: n(12), rails: [n(12)] })).toBeNull();
        expect(foul({ touching: [n(2)] })).toMatchObject({ foul: { kind: 'noRailAfterContact' } });
        // a ball not on is no contact
        expect(foul({ touching: [n(12)], railsBefore: [1] })).toMatchObject({ foul: { kind: 'noBallHit' } });
    });

    // WEPF 6f(4): potting the last group ball and the 8 in the same shot loses the frame
    it('the last ball and the 8 together lose', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        [1, 2, 3, 4, 5, 6].forEach(ballNumber => n(ballNumber).setPotted());
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(7), potted: [n(7), n(8)] }), context);

        expect(outcome.winner).toBe(1);
    });

    // WEPF 6j: no shot within the time is a standard foul
    it('the shot clock runs out: a standard foul, the cue ball in hand', () => {
        const { ruleset } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.timeFoul(withGroups(ruleset.startFrame(0), 'low'));

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'time' }, decides: null });
        expect(outcome.choices).toHaveLength(1);
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'anywhere', groups: { 0: 'low' } } });
    });
});

describe('8-ball English (Old EPA)', () => {
    // Old EPA 4: a pot or two object balls to a cushion; a foul break re-racks and the opponent starts with two visits
    it('a foul break: re-rack, the opponent breaks with two visits', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), rails: [n(1)] }), context);

        expect(outcome.choices).toHaveLength(1);
        expect(outcome.choices[0]).toMatchObject({ rerack: true, state: { player: 1, isBreak: true, visits: 2 } });
    });

    // Old EPA 4(D): the 8 potted on the break - re-rack, the same player breaks again
    it('the 8 on the break re-racks for the same player', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(8)] }), context);

        expect(outcome.winner).toBeNull();
        expect(outcome.choices[0]).toMatchObject({ rerack: true, state: { player: 0, isBreak: true } });
    });

    // Old EPA 4(E): the first legal pot decides the groups; with both groups potted the player nominates
    it('balls of both groups potted: the player chooses the group', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2), n(12)] }), context);

        expect(outcome.message).toEqual({ kind: 'chooseGroup', player: 0 });
        expect(outcome.choices.map(next => [next.option, next.state.groups?.[0]])).toEqual([
            [{ kind: 'group', player: 0, group: 'low' }, 'low'],
            [{ kind: 'group', player: 0, group: 'high' }, 'high'],
        ]);
    });

    // Old EPA 4(E): a pot on the break decides the group, the breaker continues
    it('a pot on the break decides the group', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(12)] }), context);

        expect(outcome.choices[0].state).toMatchObject({ player: 0, groups: { 0: 'high', 1: 'low' } });
    });

    // Old EPA 6, 6(B): after a foul two visits; the cue ball where it lies or in hand on or behind the baulk line
    it('a foul: two visits, the cue ball from where it lies or in baulk', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(12) }), context);

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'wrongBallFirst', hit: n(12) }, decides: 1 });
        expect(outcome.choices.map(next => [next.state.player, next.state.inHand, next.state.visits, next.state.freeShot])).toEqual([[1, null, 2, true], [1, 'baulk', 2, true]]);
    });

    // Old EPA 5, 6(B): in-off - the cue ball in hand in baulk
    it('in-off: the cue ball in hand in baulk only', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), potted: [cue] }), context);

        expect(outcome.choices).toHaveLength(1);
        expect(outcome.choices[0].state).toMatchObject({ player: 1, inHand: 'baulk', visits: 2, freeShot: true });
    });

    // Old EPA 6(C): on the first shot of the first visit any ball may be played; a pot continues the visit
    it('the free shot may hit any ball first', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const free: EightBallState = { ...withGroups(ruleset.startFrame(0), 'low'), visits: 2, freeShot: true };

        expect(ruleset.isBallOn(free, n(12))).toBe(true);
        const outcome = ruleset.evaluate(free, play(cue, { first: n(12), potted: [n(12)] }), context);
        expect(outcome.message).toBeNull();
        expect(outcome.choices[0].state).toMatchObject({ player: 0, visits: 2, freeShot: false });
    });

    // Old EPA 6: a visit without a pot leaves the second visit
    it('no pot on the first visit: the second visit', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const twoVisits: EightBallState = { ...withGroups(ruleset.startFrame(0), 'low'), visits: 2 };
        const second = ruleset.evaluate(twoVisits, play(cue, { first: n(2) }), context).choices[0].state;

        expect(second).toMatchObject({ player: 0, visits: 1 });
        expect(ruleset.evaluate(second, play(cue, { first: n(2) }), context).choices[0].state).toMatchObject({ player: 1, visits: 1 });
    });

    // Old EPA rules have no rail after contact requirement (only the break needs two balls to a cushion)
    it('no cushion after the contact is not a foul', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2) }), context);

        expect(outcome.message).toBeNull();
    });

    // Old EPA 5: potting an opponent's ball is a foul (except on the free shot)
    it("potting an opponent's ball is a foul", () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), potted: [n(2), n(12)] }), context);

        expect(outcome.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'opponentBallPotted' }, decides: 1 });
    });

    // Old EPA 8, touching ball: a ball on may be played away from, then it was hit, or into; a ball not on is no hit
    it('a touching ball on may be played away from or into', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const state = withGroups(ruleset.startFrame(0), 'low');
        const foul = (spec: Parameters<typeof play>[1]) => ruleset.evaluate(state, play(cue, spec), context).message;

        expect(foul({ touching: [n(2)] })).toBeNull();
        expect(foul({ touching: [n(2)], first: n(12) })).toBeNull();
        expect(foul({ pushed: n(2), first: n(2) })).toBeNull();
        expect(foul({ touching: [n(12)] })).toMatchObject({ foul: { kind: 'noBallHit' } });
        expect(foul({ pushed: n(12), first: n(12) })).toMatchObject({ foul: { kind: 'wrongBallFirst' } });
    });

    // Old EPA 7: the 8 and another ball in one shot lose, except on the free shot with only the opponent's balls left
    it('the 8 with another ball', () => {
        const lose = table(ENGLISH_EIGHT_BALL);
        [1, 2, 3, 4, 5, 6, 7].forEach(ballNumber => lose.n(ballNumber).setPotted());
        const cleared: EightBallState = { ...withGroups(lose.ruleset.startFrame(0), 'low'), cleared: [true, false] };
        expect(lose.ruleset.evaluate(cleared, play(lose.cue, { first: lose.n(8), potted: [lose.n(8), lose.n(12)] }), lose.context).winner).toBe(1);

        const free = table(ENGLISH_EIGHT_BALL);
        [1, 2, 3, 4, 5, 6, 7].forEach(ballNumber => free.n(ballNumber).setPotted());
        const freeShot: EightBallState = { ...cleared, visits: 2, freeShot: true };
        expect(free.ruleset.evaluate(freeShot, play(free.cue, { first: free.n(12), potted: [free.n(12), free.n(8)] }), free.context).winner).toBe(0);
    });

    // Old EPA 4(G): balls potted on a foul before the groups are decided do not decide them
    it('a foul on an open table leaves the table open', () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(open(ruleset.startFrame(0)), play(cue, { first: n(2), potted: [n(2), cue] }), context);

        expect(outcome.choices[0].state.groups).toBeNull();
    });
});

describe('Blackball WPA', () => {
    const FREE = [[1, null, 1, true], [1, 'baulk', 1, true]];
    const freeShots = ({ choices }: { choices: readonly { state: EightBallState }[] }) => choices.map(({ state }) => [state.player, state.inHand, state.visits, state.freeShot]);

    /** A break: the balls over the centre line (y = 100 on the table of the tests) at some time of the shot */
    function blackballBreak(over: number[], potted: number[] = [], scratch = false) {
        const { cue, balls, n, context } = poolBalls(15, 150);
        const ruleset = new EightBallRuleset(BLACKBALL, { table: poolTable() });
        const shotData = play(cue, { first: n(1), potted: [...potted.map(n), ...(scratch ? [cue] : [])] });
        shotData.getLog().track(balls);
        over.map(n).forEach(ball => moveTo(ball, 90));
        shotData.getLog().track(balls);
        over.map(n).forEach(ball => moveTo(ball, 120));
        return ruleset.evaluate(ruleset.startFrame(0), shotData, context);
    }

    // WPA 8.5(a), (b): from baulk; a ball pocketed or two object balls over the center string, else a foul
    it('a break needs a pot or two balls over the centre line', () => {
        const { ruleset } = table(BLACKBALL);
        expect(ruleset.cueBallZone(ruleset.startFrame(0))).toBe('baulk');
        expect(ruleset.callOptions(open(ruleset.startFrame(0)))).toBeNull();

        expect(blackballBreak([1, 9]).message).toBeNull();
        expect(blackballBreak([1, 9]).choices[0].state).toMatchObject({ player: 1, groups: null, freeShot: false });
        // 8.6, 8.7: a pot continues, the table is open after the break
        expect(blackballBreak([], [2]).choices[0].state).toMatchObject({ player: 0, groups: null });

        // 8.13: the foul gives a free shot, no new rack
        const foul = blackballBreak([1]);
        expect(foul.message).toEqual({ kind: 'poolFoul', offender: 0, foul: { kind: 'breakCrossings', reached: 1, required: 2 }, decides: 1 });
        expect(freeShots(foul)).toEqual(FREE);
        expect(foul.choices.some(({ rerack }) => rerack)).toBe(false);
        expect(freeShots(blackballBreak([1, 2], [3], true))).toEqual([FREE[1]]);
    });

    // WPA 8.5(c): the black on the break re-racks for the same player, a scratch is ignored
    it('the black on the break re-racks', () => {
        for (const scratch of [false, true]) {
            const outcome = blackballBreak([], [8], scratch);
            expect(outcome.winner).toBeNull();
            expect(outcome.choices).toHaveLength(1);
            expect(outcome.choices[0]).toMatchObject({ rerack: true, state: { player: 0, isBreak: true, freeShot: false } });
        }
    });

    // WPA 8.6: balls of only one group on a legal normal shot decide the groups, not the free shot
    it('the groups by a pot of one group on a normal shot', () => {
        const after = (potted: number[], freeShot = false) => {
            const { cue, n, ruleset, context } = table(BLACKBALL);
            return ruleset.evaluate({ ...open(ruleset.startFrame(0)), freeShot }, play(cue, { first: n(potted[0]), potted: potted.map(n) }), context).choices[0].state;
        };
        expect(after([11])).toMatchObject({ player: 0, groups: { 0: 'high', 1: 'low' } });
        expect(after([11, 2])).toMatchObject({ player: 0, groups: null });
        expect(after([11], true)).toMatchObject({ player: 0, groups: null, freeShot: false });
    });

    // WPA 8.1, 8.13: after a foul a free shot, from the position or from baulk; 3.2 is suspended for it, one visit only
    it('a foul gives one free shot', () => {
        const { cue, n, ruleset, context } = table(BLACKBALL);
        const state = withGroups(ruleset.startFrame(0), 'low');
        expect(freeShots(ruleset.evaluate(state, play(cue, { first: n(12), rails: [n(12)] }), context))).toEqual(FREE);
        expect(freeShots(ruleset.evaluate(state, play(cue, { first: n(2), potted: [cue] }), context))).toEqual([FREE[1]]);
        expect(freeShots(ruleset.timeFoul(state))).toEqual(FREE);

        const free: EightBallState = { ...state, freeShot: true };
        [12, 8].forEach(first => expect(ruleset.evaluate(free, play(cue, { first: n(first), rails: [n(first)] }), context).message).toBeNull());
        const own = ruleset.evaluate(free, play(cue, { first: n(12), potted: [n(2)] }), context);
        expect(own.choices[0].state).toMatchObject({ player: 0, visits: 1, freeShot: false });
        const none = ruleset.evaluate(free, play(cue, { first: n(12), rails: [n(12)] }), context);
        expect(none.choices[0].state).toMatchObject({ player: 1, freeShot: false, inHand: null });
    });

    // WPA 8.13(a): a foul without an own ball pocketed; only 3.2 is suspended for the free shot
    it("an opponent's ball is a foul unless an own one goes in too", () => {
        const after = (potted: number[], freeShot = false) => {
            const { cue, n, ruleset, context } = table(BLACKBALL);
            return ruleset.evaluate({ ...withGroups(ruleset.startFrame(0), 'low'), freeShot }, play(cue, { first: n(2), potted: potted.map(n) }), context);
        };
        expect(after([12]).message).toMatchObject({ kind: 'poolFoul', foul: { kind: 'opponentBallPotted' } });
        expect(after([12], true).message).toMatchObject({ foul: { kind: 'opponentBallPotted' } });
        expect(after([2, 12]).message).toBeNull();
        expect(after([2, 12]).choices[0].state).toMatchObject({ player: 0 });
    });

    // WPA 8.9: not towards a touching ball; away from it, it was hit when it is on
    it('a touching ball is played away from', () => {
        const { cue, n, ruleset, context } = table(BLACKBALL);
        const state = withGroups(ruleset.startFrame(0), 'low');
        const foul = (spec: Parameters<typeof play>[1]) => ruleset.evaluate(state, play(cue, spec), context).message;
        expect(foul({ pushed: n(2), first: n(2), rails: [n(2)] })).toMatchObject({ foul: { kind: 'pushedTouching' } });
        expect(foul({ touching: [n(2)], railsBefore: [1] })).toBeNull();
        expect(foul({ touching: [n(12)], railsBefore: [1] })).toMatchObject({ foul: { kind: 'noBallHit' } });
    });

    // WPA 8.10, 8.1: no rail is needed when no part of a ball on can be hit in a straight line
    it('a snookered player needs no rail after the contact', () => {
        /** The 2 is the only low ball; the balls of the opponent between it and the cue ball (50, 20), at y = 30 */
        const shot = (hiding: number[]) => {
            const { cue, n, ruleset, context } = table(BLACKBALL);
            [1, 3, 4, 5, 6, 7].forEach(ballNumber => n(ballNumber).setPotted());
            n(2).setPosition(position(50, 80));
            [9, 10, 11, 12, 13, 14, 15, 8].forEach((ballNumber, index) => n(ballNumber).setPosition(position(5 + 10 * index, 150)));
            hiding.forEach((x, index) => n(9 + index).setPosition(position(x, 30)));
            const state = withGroups(ruleset.startFrame(0), 'low');
            const notes = ruleset.getNotes(state, context, 'aiming')[0];
            const shotData = play(cue, { first: n(2) });
            shotData.getLog().track(context.balls.filter(ball => !ball.isPotted()));
            return { message: ruleset.evaluate(state, shotData, context).message, snookered: notes.some(({ kind }) => kind === 'snookered') };
        };
        expect(shot([50])).toEqual({ message: null, snookered: true });
        // a part of the 2 in sight: hidden enough for a snooker of snooker, not for one of blackball
        expect(shot([51.8])).toMatchObject({ message: { foul: { kind: 'noRailAfterContact' } }, snookered: false });
        expect(shot([])).toMatchObject({ message: { foul: { kind: 'noRailAfterContact' } }, snookered: false });
    });

    // WPA 8.14(a), (b): the black on an illegal shot or with own balls left loses; with the last own ball it wins
    it('losing and winning on the black', () => {
        const winner = (left: number[], potted: number[], { scratch = false, freeShot = false } = {}) => {
            const { cue, n, ruleset, context } = table(BLACKBALL);
            [1, 2, 3, 4, 5, 6, 7].filter(ballNumber => !left.includes(ballNumber)).forEach(ballNumber => n(ballNumber).setPotted());
            const state: EightBallState = { ...withGroups(ruleset.startFrame(0), 'low'), cleared: [!left.length, false], freeShot };
            return ruleset.evaluate(state, play(cue, { first: n(left[0] ?? 8), potted: [...potted.map(n), ...(scratch ? [cue] : [])] }), context).winner;
        };
        expect(winner([], [8])).toBe(0);
        expect(winner([], [8], { scratch: true })).toBe(1);
        expect(winner([], [8, 12])).toBe(1);
        expect(winner([7], [7, 8])).toBe(0);
        expect(winner([6, 7], [7, 8])).toBe(1);
        expect(winner([7], [8], { freeShot: true })).toBe(1);
    });
});

describe('heyball IHPA', () => {
    /** A break: the balls over the head string (y = 50 on the table of the tests) at some time of the shot, the balls to the rails */
    function heyballBreak({ over = [], rails = [4, 5, 6, 7], potted = [], scratch = false, state, options = IHPA_HEYBALL }: { over?: number[]; rails?: number[]; potted?: number[]; scratch?: boolean; state?: Partial<EightBallState>; options?: EightBallOptions }) {
        const { cue, balls, n, context } = poolBalls(15, 150);
        const ruleset = new EightBallRuleset(options, { table: poolTable() });
        const shotData = play(cue, { first: n(1), rails: rails.map(n), potted: [...potted.map(n), ...(scratch ? [cue] : [])] });
        shotData.getLog().track(balls);
        over.map(n).forEach(ball => moveTo(ball, 45));
        shotData.getLog().track(balls);
        over.map(n).forEach(ball => moveTo(ball, 80));
        const outcome = ruleset.evaluate({ ...ruleset.startFrame(0), ...state }, shotData, context);
        return { n, outcome, next: outcome.choices.map(({ state: after, rerack }) => [after.player, !!rerack]) };
    }

    // IHPA 6(a): the cue ball in the break area; 11: no calls
    it('breaks from the break area, nothing is called', () => {
        const { ruleset } = table(IHPA_HEYBALL);
        expect(ruleset.cueBallZone(ruleset.startFrame(0))).toBe('breakEnds');
        expect(ruleset.callOptions(open(ruleset.startFrame(0)))).toBeNull();
    });

    // IHPA 6(c)(1)-(5): four crossings of the head string, each ball potted replaces one
    it('four crossings or pots make a legal break', () => {
        for (const [over, potted, player] of [[[1, 2, 3, 9], [], 1], [[1, 2, 3], [9], 0], [[], [1, 2, 9, 10], 0]] as const) {
            const { outcome } = heyballBreak({ over: [...over], potted: [...potted] });
            expect(outcome.message).toBeNull();
            // 10: the groups are not decided on the break
            expect(outcome.choices[0].state).toMatchObject({ player, groups: null, isBreak: false });
        }
    });

    // IHPA 6(c)*: a ball that crosses the head string and is pocketed counts twice
    it('a ball over the head string and then potted counts twice', () => {
        expect(heyballBreak({ over: [1, 2, 3], potted: [3] }).outcome.message).toBeNull();
        expect(heyballBreak({ over: [1, 2], potted: [3] }).outcome.message).toMatchObject({ shortfall: { reached: 3 } });
    });

    // IHPA 6(c), options (1), (2): the table or a new rack, for the incoming player or for the breaker
    it('an illegal break: four options of the incoming player', () => {
        const { outcome, next } = heyballBreak({ over: [1, 2, 3] });
        expect(outcome.message).toEqual({ kind: 'illegalBreak', decides: 1, shortfall: { unit: 'crossings', reached: 3, required: 4 } });
        expect(next).toEqual([[1, false], [0, false], [1, true], [0, true]]);
        outcome.choices.forEach(({ state }) => expect(state.illegalBreaks).toEqual([1, 0]));
        expect(outcome.choices[0].cueBallInHand).toBe(false);
    });

    // IHPA 6, rule (a): three illegal breaks in the rack lose it
    it('the third illegal break loses the rack', () => {
        expect(heyballBreak({ state: { illegalBreaks: [1, 2] } }).outcome.winner).toBeNull();
        expect(heyballBreak({ state: { illegalBreaks: [2, 0] } }).outcome.winner).toBe(1);
    });

    // IHPA 6, rules (b), (d): fewer than four balls to the rails; not counted as an illegal break, no ball in hand
    it('a soft break: accept the table or a new rack', () => {
        const { outcome, next } = heyballBreak({ rails: [4, 5, 6], state: { illegalBreaks: [2, 0] } });
        expect(outcome.message).toEqual({ kind: 'illegalBreak', decides: 1, shortfall: { unit: 'softBreak', reached: 3, required: 4 } });
        expect(next).toEqual([[1, false], [1, true], [0, true]]);
        expect(outcome.winner).toBeNull();
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: false, state: { illegalBreaks: [2, 0] } });
    });

    // not IHPA 6(c): the set with the easier break needs only the four balls to the rails of the rules (b), (d)
    it('the easier break needs no crossings', () => {
        expect(heyballBreak({ options: EASY_BREAK_HEYBALL }).outcome.message).toBeNull();
        expect(heyballBreak({ options: EASY_BREAK_HEYBALL, rails: [4, 5, 6] }).outcome.message).toMatchObject({ shortfall: { unit: 'softBreak', reached: 3 } });
    });

    // IHPA 6, rules (d), (e): the 8 on a legal break; with the cue ball a foul
    it('the 8 on a legal break is spotted or the rack broken again', () => {
        const eight = heyballBreak({ over: [1, 2, 3], potted: [8] });
        expect(eight.next).toEqual([[0, false], [0, true]]);
        expect(eight.outcome.ballsToRespot).toEqual([eight.n(8)]);

        const scratch = heyballBreak({ over: [1, 2, 3], potted: [8], scratch: true });
        expect(scratch.next).toEqual([[1, false], [1, true]]);
        expect(scratch.outcome.choices[0].state.inHand).toBe('kitchen');
    });

    // IHPA 8: the breaker fouls - in hand behind the head string; 17: after another foul anywhere
    it('the cue ball in hand after a foul', () => {
        expect(heyballBreak({ over: [1, 2, 3, 4], scratch: true }).outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'kitchen' } });
        // on an illegal break too, when the table is accepted; the breaker cannot be made to play on
        const illegal = heyballBreak({ over: [1], scratch: true });
        expect(illegal.next).toEqual([[1, false], [1, true], [0, true]]);
        expect(illegal.outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { inHand: 'kitchen' } });

        const { cue, n, ruleset, context } = table(IHPA_HEYBALL);
        const foul = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(12) }), context);
        expect(foul.choices[0].state).toMatchObject({ player: 1, inHand: 'anywhere' });
    });

    // IHPA 12.1: the first-hit ball or a ball of its group decides the groups; 10: else the table stays open, the turn passes
    it('the groups by the ball hit first', () => {
        const after = (first: number, potted: number[]) => {
            const { cue, n, ruleset, context } = table(IHPA_HEYBALL);
            return ruleset.evaluate(open(ruleset.startFrame(0)), play(cue, { first: n(first), potted: potted.map(n) }), context).choices[0].state;
        };
        expect(after(2, [3])).toMatchObject({ player: 0, groups: { 0: 'low', 1: 'high' } });
        expect(after(2, [3, 11])).toMatchObject({ player: 0, groups: { 0: 'low' } });
        expect(after(2, [11])).toMatchObject({ player: 1, groups: null });
    });

    // IHPA 12.2: a rail after the contact; 15.1: a frozen ball may be played in any direction
    it('no rail after the contact is a foul, playing into a frozen ball is not', () => {
        const { cue, n, ruleset, context } = table(IHPA_HEYBALL);
        const state = withGroups(ruleset.startFrame(0), 'low');
        expect(ruleset.evaluate(state, play(cue, { first: n(2) }), context).message).toMatchObject({ foul: { kind: 'noRailAfterContact' } });
        expect(ruleset.evaluate(state, play(cue, { first: n(2), rails: [n(2)], pushed: n(2) }), context).message).toBeNull();
    });

    // IHPA 20(a), (b), (d): the 8 with a foul, with the last ball of the group, before the group is cleared; 11: any pocket wins
    it('losing and winning on the 8', () => {
        const winner = (cleared: boolean, first: number, potted: number[], scratch = false) => {
            const { cue, n, ruleset, context } = table(IHPA_HEYBALL);
            const state: EightBallState = { ...withGroups(ruleset.startFrame(0), 'low'), cleared: [cleared, false] };
            return ruleset.evaluate(state, play(cue, { first: n(first), potted: [...potted.map(n), ...(scratch ? [cue] : [])], pocket: 2 }), context).winner;
        };
        expect(winner(true, 8, [8])).toBe(0);
        expect(winner(true, 8, [8], true)).toBe(1);
        expect(winner(false, 7, [7, 8])).toBe(1);
        expect(winner(false, 2, [8])).toBe(1);
    });
});

function moveTo(objectBall: TestBall, y: number): void {
    objectBall.setPosition(position(objectBall.getPosition().getX(), y));
}
