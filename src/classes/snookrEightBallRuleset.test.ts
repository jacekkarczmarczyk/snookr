import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import type { SnookrBall } from './SnookrBall';
import { ENGLISH_EIGHT_BALL, SnookrEightBallRuleset, WEPF_EIGHT_BALL, WPA_EIGHT_BALL } from './SnookrEightBallRuleset';
import type { EightBallOptions, EightBallState } from './SnookrEightBallRuleset';
import type { RulesContext } from './SnookrRuleset';
import type { ShotCall } from './SnookrShotData';
import { ball, ballSet, shot } from './testing';

/**
 * A table 100 x 200, the head cushion (breaking end) at y = 0, the centre line at y = 100. The object balls stand
 * at y = 50 (before the centre line) unless a test moves them.
 */
function table(options: EightBallOptions) {
    const cue = ball('white', 50, 20);
    const balls = Array.from({ length: 15 }, (_, index) => ball(index + 1 <= 7 ? 'red' : index + 1 === 8 ? 'black' : 'yellow', 5 + 6 * index, 50));
    const numbers = new Map<SnookrBall, number>(balls.map((objectBall, index) => [objectBall, index + 1]));
    const ruleset = new SnookrEightBallRuleset(options, {
        numberOf: objectBall => numbers.get(objectBall) ?? 0,
        table: { along: point => point.getY(), length: 200 },
    });
    const n = (ballNumber: number): SnookrBall => balls[ballNumber - 1];
    const context: RulesContext = { balls: ballSet(cue, ...balls), cueBall: cue, scores: [0, 0], names: ['Ala', 'Ola'] };
    return { cue, n, ruleset, context };
}

interface PoolShot {
    first?: SnookrBall | null;
    potted?: SnookrBall[];
    /** balls reaching a cushion after the contact */
    rails?: SnookrBall[];
    pushed?: SnookrBall | null;
    call?: ShotCall;
    /** pocket of every potted ball */
    pocket?: number;
}

function play(cue: SnookrBall, { first = null, potted = [], rails = [], pushed = null, call, pocket = 0 }: PoolShot) {
    const shotData = shot({ firstTouched: first, potted, pushed, touching: pushed ? [pushed] : [] });
    const at = cue.getPosition();
    shotData.getLog().add([
        ...(first ? [{ type: 'balls' as const, ball1: cue, ball2: first, position1: at, position2: at }] : []),
        ...rails.map(railBall => ({ type: 'cushion' as const, ball: railBall, element: 0, position: at })),
        ...potted.map(pottedBall => ({ type: 'pot' as const, ball: pottedBall, pot: pocket })),
    ]);
    shotData.setCall(call ?? null);
    return shotData;
}

/** State after the break, table open, player 0 at the table */
function open(state: EightBallState): EightBallState {
    return { ...state, isBreak: false, inHand: null };
}

function withGroups(state: EightBallState, group0: 'low' | 'high'): EightBallState {
    return { ...open(state), groups: { 0: group0, 1: group0 === 'low' ? 'high' : 'low' } };
}

describe('8-ball WPA', () => {
    // WPA 4.3(d): no pot and fewer than four object balls to the rails - accept, re-rack and break, or re-break
    it('an illegal break gives the incoming player three options', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), rails: [n(1), n(2), n(3)] }), context);

        expect(outcome.question?.title).toBe('Nieprawidłowe rozbicie · decyduje Ola');
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack])).toEqual([[1, false], [1, true], [0, true]]);
        expect(outcome.choices[1].state.isBreak).toBe(true);
    });

    // WPA 4.3(d), 2.7: four object balls to the rails (a pocketed ball counts as driven) make a legal break
    it('four balls to the rails without a pot: the incoming player plays on an open table', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), rails: [n(1), n(2), n(3), n(4)] }), context);

        expect(outcome.question).toBeNull();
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

        expect(outcome.ballsToRespot.map(respotted => respotted)).toEqual([n(8)]);
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack])).toEqual([[0, false], [0, true]]);
        expect(outcome.winner).toBeNull();
    });

    // WPA 4.3(f): the 8 and a scratch on the break - the incoming player spots the 8 and plays from the kitchen, or re-breaks
    it('the 8 with a scratch on the break', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(8), cue] }), context);

        expect(outcome.choices.map(next => [next.state.player, next.state.inHand, !!next.rerack])).toEqual([[1, 'kitchen', false], [1, 'kitchen', true]]);
        expect(outcome.ballsToRespot.count()).toBe(1);
    });

    // WPA 4.3(a), 4.3(h): break from the kitchen; a scratch on a legal break gives the cue ball in hand behind the head string
    it('a scratch on a legal break: the cue ball in hand in the kitchen', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        expect(ruleset.cueBallZone(ruleset.startFrame(0))).toBe('kitchen');

        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2), cue] }), context);

        expect(outcome.question?.title).toBe('Faul: Biała w łuzie na rozbiciu');
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'kitchen' } });
    });

    // WPA 4.4: on an open table the legally pocketed called ball decides the groups
    it('the called ball potted on an open table decides the groups', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const state = open(ruleset.startFrame(0));
        const outcome = ruleset.evaluate(state, play(cue, { first: n(12), potted: [n(12), n(3)], call: { ball: n(12), pocket: 0 } }), context);

        expect(outcome.choices[0].state).toMatchObject({ player: 0, groups: { 0: 'high', 1: 'low' } });
    });

    // WPA 4.4: the 8 is not a ball on of the open table
    it('hitting the 8 first on an open table is a foul', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(open(ruleset.startFrame(0)), play(cue, { first: n(8), rails: [n(8)] }), context);

        expect(outcome.question?.title).toBe('Faul: Pierwsza trafiona bila: 8');
    });

    // WPA 3.3, 4.9: no ball to a rail after the contact is a foul; the cue ball in hand anywhere
    it('no rail after contact is a foul, the cue ball in hand anywhere', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2) }), context);

        expect(outcome.question?.title).toBe('Faul: Po trafieniu żadna bila nie dotknęła bandy');
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHand: 'anywhere' } });
    });

    // WPA 3.3: a pocketed ball replaces the rail after contact
    it('a pot needs no rail', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), potted: [n(2)] }), context);

        expect(outcome.question).toBeNull();
        expect(outcome.choices[0].state.player).toBe(0);
    });

    // WPA 3.7: shooting into a touching ball is a legal contact
    it('playing into a touching ball is not a foul', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), rails: [n(2)], pushed: n(2) }), context);

        expect(outcome.question).toBeNull();
    });

    // WPA 4.5, 4.6: the player goes on after pocketing the called ball; a safety or another ball ends the turn without a foul
    it('the called ball keeps the player at the table, a safety does not', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        const state = withGroups(ruleset.startFrame(0), 'low');

        expect(ruleset.evaluate(state, play(cue, { first: n(2), potted: [n(2)], call: { ball: n(2), pocket: 0 } }), context).choices[0].state.player).toBe(0);
        expect(ruleset.evaluate(state, play(cue, { first: n(3), potted: [n(3)], call: { ball: n(2), pocket: 0 } }), context).choices[0].state.player).toBe(1);
        const safety = ruleset.evaluate(state, play(cue, { first: n(4), potted: [n(4)], call: { safety: true } }), context);
        expect(safety.question).toBeNull();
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

    // WPA 4.8: when the group is cleared the 8 is the ball on
    it('potting the last ball of the group puts the player on the 8', () => {
        const { cue, n, ruleset, context } = table(WPA_EIGHT_BALL);
        [1, 2, 3, 4, 5, 6].forEach(ballNumber => n(ballNumber).setPotted());
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(7), potted: [n(7)] }), context);
        const next = outcome.choices[0].state;

        expect(next.cleared).toEqual([true, false]);
        expect(ruleset.isBallOn(next, n(8))).toBe(true);
        expect(ruleset.isBallOn(next, n(9))).toBe(false);
        expect(ruleset.getNotes(next, context, 'aiming')).toEqual([[{ text: 'Na ósemkę', tone: 'gold' }], [{ text: 'Połówki' }]]);
    });
});

describe('8-ball WEPF International', () => {
    // WEPF 4e, 4f, 4g: break from baulk; fewer than three points re-racks, the opponent breaks or gives the break back
    it('a break below three points re-racks', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        expect(ruleset.cueBallZone(ruleset.startFrame(0))).toBe('baulk');

        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2)], rails: [n(3), n(4)] }), context);

        expect(outcome.question?.description).toBe('Rozbicie dało 1 z 3 wymaganych punktów, bile zostaną ustawione od nowa.');
        expect(outcome.choices.map(next => [next.state.player, !!next.rerack])).toEqual([[1, true], [0, true]]);
    });

    // WEPF 4f: a point for each potted ball and each ball wholly over the centre line
    it('two pots and a ball wholly over the centre line make a legal break', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        moveTo(n(9), 102);
        // the ball radius is 1: this one is only partly over the line
        moveTo(n(10), 100.5);
        const outcome = ruleset.evaluate(ruleset.startFrame(0), play(cue, { first: n(1), potted: [n(2), n(3)] }), context);

        expect(outcome.question).toBeNull();
        expect(outcome.choices[0].state).toMatchObject({ player: 0, groups: null });

        const short = table(WEPF_EIGHT_BALL);
        moveTo(short.n(9), 102);
        moveTo(short.n(10), 100.5);
        const shortOutcome = short.ruleset.evaluate(short.ruleset.startFrame(0), play(short.cue, { first: short.n(1), potted: [short.n(2)] }), short.context);
        expect(shortOutcome.question?.description).toBe('Rozbicie dało 2 z 3 wymaganych punktów, bile zostaną ustawione od nowa.');
    });

    // WEPF 4h, 4i: the 8 potted on the break is spotted; as the only ball potted the turn passes, with others the breaker continues
    it('the 8 on the break is spotted', () => {
        const alone = table(WEPF_EIGHT_BALL);
        [9, 10].forEach(ballNumber => moveTo(alone.n(ballNumber), 150));
        const onlyEight = alone.ruleset.evaluate(alone.ruleset.startFrame(0), play(alone.cue, { first: alone.n(1), potted: [alone.n(8)] }), alone.context);
        expect(onlyEight.ballsToRespot.map(respotted => respotted)).toEqual([alone.n(8)]);
        expect(onlyEight.choices[0].state.player).toBe(1);

        const withOthers = table(WEPF_EIGHT_BALL);
        moveTo(withOthers.n(9), 150);
        const more = withOthers.ruleset.evaluate(withOthers.ruleset.startFrame(0), play(withOthers.cue, { first: withOthers.n(1), potted: [withOthers.n(8), withOthers.n(2)] }), withOthers.context);
        expect(more.ballsToRespot.count()).toBe(1);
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

        expect(outcome.question).toBeNull();
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: false, state: { player: 1 } });
    });

    // WEPF 6p(b): the cue ball reaching a cushion after the contact makes a legal shot
    it('the cue ball to a cushion is enough for a legal shot', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), rails: [cue] }), context);

        expect(outcome.question).toBeNull();
    });

    // WEPF 6o(1), 6e(14): the player must play away from a touching ball
    it('playing into a touching ball is a foul', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), rails: [n(2)], pushed: n(2) }), context);

        expect(outcome.question?.title).toBe('Faul: Uderzenie w stykającą się bilę');
        expect(outcome.choices[0].state.inHand).toBe('anywhere');
    });

    // WEPF 6f(4): potting the last group ball and the 8 in the same shot loses the frame
    it('the last ball and the 8 together lose', () => {
        const { cue, n, ruleset, context } = table(WEPF_EIGHT_BALL);
        [1, 2, 3, 4, 5, 6].forEach(ballNumber => n(ballNumber).setPotted());
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(7), potted: [n(7), n(8)] }), context);

        expect(outcome.winner).toBe(1);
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

        expect(outcome.question?.title).toBe('Wbite bile obu grup · wybiera Ala');
        expect(outcome.choices.map(next => [next.label, next.state.groups?.[0]])).toEqual([['Czerwone', 'low'], ['Żółte', 'high']]);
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

        expect(outcome.question?.title).toBe('Faul: Pierwsza trafiona bila: 12 · decyduje Ola');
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
        expect(outcome.question).toBeNull();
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

        expect(outcome.question).toBeNull();
    });

    // Old EPA 5: potting an opponent's ball is a foul (except on the free shot)
    it("potting an opponent's ball is a foul", () => {
        const { cue, n, ruleset, context } = table(ENGLISH_EIGHT_BALL);
        const outcome = ruleset.evaluate(withGroups(ruleset.startFrame(0), 'low'), play(cue, { first: n(2), potted: [n(2), n(12)] }), context);

        expect(outcome.question?.title).toBe('Faul: Wbita bila przeciwnika · decyduje Ola');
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

function moveTo(objectBall: SnookrBall, y: number): void {
    objectBall.setPosition(Point.create(objectBall.getPosition().getX(), y));
}
