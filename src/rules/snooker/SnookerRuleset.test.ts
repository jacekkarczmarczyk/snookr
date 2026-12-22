import { describe, expect, it } from 'vitest';
import type { Ball } from '../ball';
import type { BallSet } from '../BallSet';
import type { RulesContext } from '../Ruleset';
import { SNOOKER_SHOOTOUT, SNOOKER_SIX_REDS, SnookerRuleset } from './SnookerRuleset';
import type { SnookerState } from './SnookerRuleset';
import type { ShotRecorder } from '../Shot';
import type { SnookerBallOn } from './ballOn';
import { MAX_MISSES } from './foulOptions';
import { ANY_COLOR, ball, ballSet, colorOn, freeBallOn, position, R, RED, shot } from '../testing';

const ruleset = new SnookerRuleset();

function context(balls: BallSet, scores: [number, number] = [0, 0]): RulesContext {
    return { balls: balls.toArray(), cueBall: balls.first('white') as Ball, scores, random: () => 0 };
}

function state(player: number, ballOn: SnookerBallOn, missCount = 0): SnookerState {
    return { player, ballOn, missCount };
}

/**
 * Open table: no ball is in the way of another.
 */
function openTable() {
    const white = ball('white', 0, 0);
    const red = ball('red', 50, 0);
    const red2 = ball('red', 50, 10);
    const blue = ball('blue', 0, 50);
    const black = ball('black', 30, -40);
    return { white, red, red2, blue, black, balls: ballSet(white, red, red2, blue, black) };
}

describe('snooker ruleset: the shot', () => {
    // WPBSA Section 3 Rule 1(c) and Rule 3(h)(i): points for a pot go to the striker, who plays on
    it('a pot is played on at once by the same player', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(0, RED), shot({ firstTouched: t.red, potted: [t.red] }), context(t.balls));
        expect(outcome.points).toEqual([1, 0]);
        expect(outcome.winner).toBe(null);
        expect(outcome.message).toBe(null);
        expect(outcome.choices).toHaveLength(1);
        expect(outcome.choices[0].state.player).toBe(0);
        expect(outcome.choices[0].state.ballOn).toEqual(ANY_COLOR);
        expect(outcome.choices[0].cueBallInHand).toBe(false);
    });

    // WPBSA Section 3 Rule 3(j): the turn ends without a pot
    it('a shot without a pot passes the turn without a question', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(0, RED), shot({ firstTouched: t.red }), context(t.balls));
        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.message).toBe(null);
        expect(outcome.choices[0].state.player).toBe(1);
    });

    // WPBSA Section 3 Rule 1(d): penalty points are added to the opponent's score
    it('the penalty goes to the opponent', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(0, RED), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.points).toEqual([0, 5]);
    });

    // WPBSA Section 3 Rule 10(f): after an in-off the next stroke is played from in-hand
    it('after an in-off the cue ball comes back in hand', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(0, RED), shot({ firstTouched: t.red, potted: [t.white] }), context(t.balls));
        expect(outcome.ballsToRespot).toContain(t.white);
        expect(outcome.choices.every(choice => choice.cueBallInHand)).toBe(true);
    });

    // WPBSA Section 3 Rule 8(c)(i): playing away from a touching ball on is no foul
    it('playing away from a touching ball on is judged as hitting it', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        const shotData = shot({ touching: [red] });
        const outcome = ruleset.evaluate(state(0, RED), shotData, context(ballSet(white, red)));
        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.message).toBe(null);
        // the shot is only read
        expect(shotData.getFirstTouched()).toBeNull();
    });

    // WPBSA Section 3 Rule 12(b)(ii) and Rule 11(a)(viii): snookered by the nominated free ball
    it('leaving the opponent snookered behind the free ball is a foul', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 10, 0);
        const red = ball('red', 20, 0);
        const shotData = shot({ firstTouched: blue });
        const outcome = ruleset.evaluate(state(0, freeBallOn('red')), shotData, context(ballSet(white, blue, red)));
        expect(outcome.points).toEqual([0, 4]);
        expect(outcome.message).toMatchObject({ kind: 'snookerFoul', fouls: [{ kind: 'snookeredBehindNominated', ball: blue, freeBall: true }] });
    });

    it('judges the shot while the balls roll', () => {
        const t = openTable();
        const red = state(0, RED);
        expect(ruleset.judge(red, shot({ firstTouched: t.red, potted: [t.red] }))).toBe('scoring');
        expect(ruleset.judge(red, shot({ firstTouched: t.blue }))).toBe('foul');
        expect(ruleset.judge(red, shot({ firstTouched: t.red }))).toBe('neutral');
    });
});

describe('snooker ruleset: after a foul', () => {
    // WPBSA Section 3 Rule 10(h)(ii) and Rule 14(b): the incoming player plays, asks the offender to play again,
    // or - after a miss - to play again from the original position
    it('the other player chooses: play, let the offender play again, or put the balls back', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(0, RED), shot({ firstTouched: t.blue }), context(t.balls));

        expect(outcome.message).toEqual({
            kind: 'snookerFoul',
            offender: 0,
            fouls: [{ kind: 'wrongBallFirst', hit: t.blue, ballOn: { kind: 'red' } }],
            penalty: 5,
            decides: true,
            inHandAnywhere: false,
            missWarning: false,
        });
        expect(outcome.choices.map(choice => choice.option)).toEqual([
            { kind: 'turn', player: 1, how: 'plays', ballOn: { kind: 'red' }, inHand: undefined },
            { kind: 'turn', player: 0, how: 'again', ballOn: { kind: 'red' }, inHand: undefined },
            { kind: 'restore', player: 0, miss: { count: 1, max: MAX_MISSES } },
        ]);
        const [incoming, offenderAgain, restore] = outcome.choices;
        expect(incoming.state.player).toBe(1);
        expect(offenderAgain.state.player).toBe(0);
        expect(restore.state.player).toBe(0);
        expect(restore.restoreBalls).toBe(true);
        expect(restore.state.missCount).toBe(1);
        expect(incoming.state.missCount).toBe(0);
    });

    // WPBSA Section 3 Rule 14(d); simplified here to a limit of MAX_MISSES restores
    it('after MAX_MISSES restores in a row the balls stay', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(0, RED, MAX_MISSES), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.choices.some(choice => choice.restoreBalls)).toBe(false);
    });

    // WPBSA Section 3 Rule 14(a)(i): no miss when a player required penalty points before or as a result of the stroke
    it('no miss when a player needs snookers before or after the foul', () => {
        const white = ball('white', 0, 0);
        const pink = ball('pink', 30, 0);
        const black = ball('black', -30, 0);
        const balls = ballSet(white, pink, black);
        const pinkOn = state(0, colorOn('pink'));
        const missed = () => shot({ firstTouched: black });

        // 13 left: the player at the table is 20 behind before the shot
        expect(ruleset.evaluate(pinkOn, missed(), context(balls, [40, 60])).choices.some(choice => choice.restoreBalls)).toBe(false);
        // 7 points for the opponent leave the player 14 behind with 13 left
        expect(ruleset.evaluate(pinkOn, missed(), context(balls, [50, 57])).choices.some(choice => choice.restoreBalls)).toBe(false);
        // level before and close after: the miss can be called
        expect(ruleset.evaluate(pinkOn, missed(), context(balls, [50, 50])).choices.some(choice => choice.restoreBalls)).toBe(true);
    });

    it('the cue ball in hand is named in the options', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(0, RED), shot({ firstTouched: t.red, potted: [t.white] }), context(t.balls));
        expect(outcome.choices[0].option).toEqual({ kind: 'turn', player: 1, how: 'plays', ballOn: { kind: 'red' }, inHand: 'D' });
    });
});

describe('snooker ruleset: end of the frame', () => {
    // WPBSA Section 3 Rule 4(a) and Rule 1(f)(i): the last black ends the frame, the higher score wins
    it('potting the last black ends the frame', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const outcome = ruleset.evaluate(state(1, colorOn('black')), shot({ firstTouched: black, potted: [black] }), context(ballSet(white, black), [40, 50]));
        expect(outcome.points).toEqual([0, 7]);
        expect(outcome.winner).toBe(1);
    });

    // WPBSA Section 3 Rule 4(a): a foul on the last black ends the frame too
    it('a foul on the last black ends the frame', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const outcome = ruleset.evaluate(state(0, colorOn('black')), shot(), context(ballSet(white, black), [50, 50]));
        expect(outcome.points).toEqual([0, 7]);
        expect(outcome.winner).toBe(1);
    });

    // WPBSA Section 3 Rule 4(b): on a tie the Black is spotted, lots are drawn, the next player plays from in-hand
    it('a tie: the black is re-spotted and a drawn player plays with the cue ball in hand', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const outcome = ruleset.evaluate(state(0, colorOn('black')), shot({ firstTouched: black, potted: [black] }), context(ballSet(white, black), [10, 17]));

        expect(outcome.winner).toBe(null);
        expect(outcome.ballsToRespot.map(respotted => respotted.getBallType()).sort()).toEqual(['black', 'white']);
        expect(outcome.message).toEqual({ kind: 'respottedBlack', score: 17, starter: 0 });
        expect(outcome.choices).toHaveLength(1);
        const [choice] = outcome.choices;
        expect(choice.cueBallInHand).toBe(true);
        expect(choice.state).toMatchObject({ player: 0, ballOn: colorOn('black') });

        // the lots are drawn with the random of the context
        black.setPotted();
        const drawn = ruleset.evaluate(state(0, colorOn('black')), shot({ firstTouched: black, potted: [black] }), { ...context(ballSet(white, black), [10, 17]), random: () => 0.7 });
        expect(drawn.message).toEqual({ kind: 'respottedBlack', score: 17, starter: 1 });
        expect(drawn.choices[0].state.player).toBe(1);
    });
});

describe('Six Reds Snooker', () => {
    const sixReds = new SnookerRuleset(SNOOKER_SIX_REDS);

    // WPBSA Section 3 Rule 19(a), (b): five misses in a row, the warning after the fourth
    it('the fourth miss is put back with a warning', () => {
        const t = openTable();
        const outcome = sixReds.evaluate(state(0, RED, 3), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.choices.map(choice => choice.option)).toContainEqual({ kind: 'restore', player: 0, miss: { count: 4, max: 5 } });
        expect(outcome.message).toMatchObject({ kind: 'snookerFoul', missWarning: true });
        // snooker: three misses
        expect(ruleset.evaluate(state(0, RED, 3), shot({ firstTouched: t.blue }), context(t.balls)).choices).toHaveLength(2);
    });

    // WPBSA Section 3 Rule 19(b)(i)-(iii): at the fifth miss the balls are not put back; the other player may play
    // from the position, ask the offender to, or play the cue ball from anywhere (without the free ball)
    it('at the fifth miss the cue ball from anywhere', () => {
        const t = openTable();
        const outcome = sixReds.evaluate(state(0, RED, 4), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.choices.map(choice => choice.option)).toEqual([
            { kind: 'turn', player: 1, how: 'plays', ballOn: { kind: 'red' }, inHand: undefined },
            { kind: 'turn', player: 0, how: 'again', ballOn: { kind: 'red' }, inHand: undefined },
            { kind: 'turn', player: 1, how: 'plays', ballOn: { kind: 'red' }, inHand: 'anywhere', miss: { count: 5, max: 5 } },
        ]);
        expect(outcome.message).toMatchObject({ kind: 'snookerFoul', missWarning: false });
        const anywhere = outcome.choices[2];
        expect(anywhere).toMatchObject({ cueBallInHand: true, state: { player: 1, missCount: 0, inHandAnywhere: true } });
        expect(anywhere.restoreBalls).toBeUndefined();
        expect(sixReds.cueBallZone(anywhere.state)).toBe('anywhere');
        // R19(c): playing from the position ends the misses
        expect(outcome.choices[1].state.missCount).toBe(0);
    });

    // WPBSA Section 3 Rule 19(d), Rule 11(a)(ix): after a red the opponent must not be left snookered behind the
    // nominated colour - the value of the ball on
    it('leaving the opponent snookered behind the nominated colour is a foul', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 10, 0);
        const red = ball('red', 20, 0);
        const balls = ballSet(white, blue, red);
        const foul = shot({ nominated: blue, firstTouched: blue });
        const outcome = sixReds.evaluate(state(0, ANY_COLOR), foul, context(balls));
        expect(outcome.points).toEqual([0, 5]);
        expect(outcome.message).toMatchObject({ kind: 'snookerFoul', fouls: [{ kind: 'snookeredBehindNominated', ball: blue, freeBall: false }], penalty: 5 });

        // the colour potted: no foul; snooker: no such foul
        blue.setPotted();
        expect(sixReds.evaluate(state(0, ANY_COLOR), shot({ nominated: blue, firstTouched: blue, potted: [blue] }), context(balls)).points).toEqual([5, 0]);
        blue.setPotted(false);
        expect(ruleset.evaluate(state(0, ANY_COLOR), shot({ nominated: blue, firstTouched: blue }), context(balls)).points).toEqual([0, 0]);
    });
});

describe('Snooker Shootout', () => {
    const shootOut = new SnookerRuleset(SNOOKER_SHOOTOUT);

    /** The shot with a ball reaching a cushion at the point */
    function withCushion(shotData: ShotRecorder, cushionBall: Ball, x = 0, y = 0): ShotRecorder {
        shotData.getLog().add([{ type: 'cushion', ball: cushionBall, element: 0, position: position(x, y) }]);
        return shotData;
    }

    // Snooker Shootout R1, R3: ten minutes a frame, 15 seconds a shot, 10 in the last five minutes; snooker has none
    it('the frame clock and the shot clock', () => {
        const red0 = state(0, RED);
        expect(shootOut.frameSeconds).toBe(600);
        expect(shootOut.shotClock(red0, 0)).toEqual({ seconds: 15, extension: 0 });
        expect(shootOut.shotClock(red0, 299)).toEqual({ seconds: 15, extension: 0 });
        expect(shootOut.shotClock(red0, 300)).toEqual({ seconds: 10, extension: 0 });
        expect(ruleset.frameSeconds).toBeUndefined();
        expect(ruleset.shotClock(red0, 0)).toBeNull();
    });

    // Snooker Shootout R15, R19(i): after every foul the cue ball in hand anywhere, no "play again" and no miss
    it('after a foul the incoming player has the cue ball in hand anywhere, without a choice', () => {
        const t = openTable();
        const outcome = shootOut.evaluate(state(0, RED), withCushion(shot({ firstTouched: t.blue }), t.blue), context(t.balls));

        expect(outcome.points).toEqual([0, 5]);
        expect(outcome.message).toEqual({
            kind: 'snookerFoul',
            offender: 0,
            fouls: [{ kind: 'wrongBallFirst', hit: t.blue, ballOn: { kind: 'red' } }],
            penalty: 5,
            decides: false,
            inHandAnywhere: true,
            missWarning: false,
        });
        expect(outcome.choices).toHaveLength(1);
        const [choice] = outcome.choices;
        expect(choice).toMatchObject({ cueBallInHand: true, state: { player: 1, inHandAnywhere: true } });
        expect(shootOut.cueBallZone(choice.state)).toBe('anywhere');
        expect(shootOut.cueBallZone(state(0, RED))).toBe('D');
    });

    // Snooker Shootout R17: no ball to a cushion and no pot - five points or the value of the ball on
    it('a stroke without a cushion or a pot is a foul', () => {
        const t = openTable();
        const red0 = state(0, RED);
        const noCushion = shootOut.evaluate(red0, shot({ firstTouched: t.red }), context(t.balls));
        expect(noCushion.points).toEqual([0, 5]);
        expect(noCushion.message).toMatchObject({ kind: 'snookerFoul', fouls: [{ kind: 'noCushion' }], penalty: 5, inHandAnywhere: true });

        const pink0 = state(0, colorOn('pink'));
        const pink = ball('pink', 30, 0);
        expect(shootOut.evaluate(pink0, shot({ firstTouched: pink }), context(ballSet(t.white, pink, t.black))).points).toEqual([0, 6]);

        const withRail = shootOut.evaluate(red0, withCushion(shot({ firstTouched: t.red }), t.red), context(t.balls));
        expect(withRail.points).toEqual([0, 0]);
        expect(withRail.message).toBeNull();
        // snooker has no such foul
        expect(ruleset.evaluate(red0, shot({ firstTouched: t.red }), context(t.balls)).points).toEqual([0, 0]);
    });

    // Snooker Shootout R16: the time foul - five points or the value of the ball on, the cue ball in hand
    it('the shot clock runs out: a time foul', () => {
        const t = openTable();
        const outcome = shootOut.timeFoul(state(0, RED), context(t.balls));
        expect(outcome.points).toEqual([0, 5]);
        expect(outcome.message).toMatchObject({ kind: 'snookerFoul', fouls: [{ kind: 'time' }], penalty: 5, inHandAnywhere: true });
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHandAnywhere: true } });

        expect(shootOut.timeFoul(state(1, colorOn('black')), context(ballSet(t.white, t.black))).points).toEqual([7, 0]);
    });

    // Snooker Shootout R13, R16: with the black alone the time foul ends the frame too
    it('a time foul on the last black ends the frame', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const outcome = shootOut.timeFoul(state(1, colorOn('black')), context(ballSet(white, black), [30, 25]));
        expect(outcome.points).toEqual([7, 0]);
        expect(outcome.winner).toBe(0);
        expect(outcome.choices).toEqual([]);
    });

    // Snooker Shootout R13, R14: with the black alone the first foul ends the frame, even at a tie - then the decider
    it('a foul on the last black ends the frame; a tie goes to the blue ball decider', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const blue = ball('blue', 0, 50);
        blue.setPotted();
        const balls = ballSet(white, black, blue);
        // the cue ball misses the black
        const lost = shootOut.evaluate(state(0, colorOn('black')), withCushion(shot(), white), context(balls, [20, 30]));
        expect(lost.winner).toBe(1);

        const tie = shootOut.evaluate(state(0, colorOn('black')), shot({ firstTouched: black }), context(balls, [37, 30]));
        expect(tie.winner).toBeNull();
        expect(tie.message).toMatchObject({ kind: 'blueDecider', after: 'lastBlack', score: 37 });
        expect(tie.choices[0].state.decider).toEqual({ attempts: [0, 0], pots: [0, 0] });
        expect(tie.choices[0].respotOnly?.map(respotted => respotted.getBallType()).sort()).toEqual(['blue', 'white']);
    });

    // Snooker Shootout R1, R14: when the time is up the higher score wins, a tie goes to the decider
    it('the time is up', () => {
        const t = openTable();
        const red0 = state(0, RED);
        const won = shootOut.timeUp(red0, context(t.balls, [12, 30]));
        expect(won.winner).toBe(1);
        expect(won.message).toEqual({ kind: 'timeUp', scores: [12, 30], winner: 1 });

        const tie = shootOut.timeUp(red0, context(t.balls, [30, 30]));
        expect(tie.winner).toBeNull();
        expect(tie.choices[0].cueBallInHand).toBe(true);
        expect(tie.choices[0].state.ballOn).toEqual(colorOn('blue'));
        expect(tie.choices[0].respotOnly).toHaveLength(2);
    });

    // Snooker Shootout R14: alternate attempts, the blue potted directly; the first to pot more from an equal number
    // of attempts wins; a cushion away from the jaws of the pocket does not score
    it('the blue ball decider', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 0, 50);
        const balls = ballSet(white, blue);
        const first = { ...state(0, colorOn('blue')), decider: { attempts: [0, 0] as [number, number], pots: [0, 0] as [number, number] } };

        const potted = shootOut.evaluate(first, shot({ firstTouched: blue, potted: [blue] }), context(balls));
        expect(potted.winner).toBeNull();
        expect(potted.message).toEqual({ kind: 'deciderAttempt', player: 0, potted: true, pots: [1, 0], winner: null, next: 1 });
        expect(potted.choices[0]).toMatchObject({ cueBallInHand: true, restoreBalls: true, state: { player: 1, decider: { attempts: [1, 0], pots: [1, 0] } } });

        const second = potted.choices[0].state;
        blue.setPotted(false);
        const missed = shootOut.evaluate(second, withCushion(shot({ firstTouched: blue, potted: [blue] }), blue, 0, 20), context(balls));
        expect(missed.winner).toBe(0);
        expect(missed.message).toMatchObject({ kind: 'deciderAttempt', player: 1, potted: false, winner: 0 });

        blue.setPotted(false);
        const jaws = shootOut.evaluate(second, withCushion(shot({ firstTouched: blue, potted: [blue] }), blue, 0, 52), context(balls));
        expect(jaws.winner).toBeNull();
        expect(jaws.choices[0].state.decider).toEqual({ attempts: [1, 1], pots: [1, 1] });
    });
});

describe('snooker ruleset: notes', () => {
    // WPBSA Section 2 Rule 17: snookered
    it('snookered, not while placing the cue ball', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        const blue = ball('blue', 10, 0);
        const balls = ballSet(white, red, blue);
        const red0 = state(0, RED);
        expect(ruleset.getNotes(red0, context(balls), 'aiming')[0]).toEqual([{ kind: 'snookered' }]);
        expect(ruleset.getNotes(red0, context(balls), 'inHand')[0]).toEqual([]);
    });

    // WPBSA Section 2 Rule 13 and Section 3 Rule 12: free ball
    it('free ball instead of snooker', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        const blue = ball('blue', 10, 0);
        expect(ruleset.getNotes(state(1, freeBallOn('red')), context(ballSet(white, red, blue)), 'aiming')[1]).toEqual([{ kind: 'freeBall' }]);
    });

    // WPBSA Section 3 Rule 8(a): touching ball, shown only while the player aims
    it('touching ball while aiming', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        const balls = ballSet(white, red);
        const red0 = state(0, RED);
        expect(ruleset.getNotes(red0, context(balls), 'aiming')[0]).toContainEqual({ kind: 'touchingBall' });
        expect(ruleset.getNotes(red0, context(balls), 'rolling')[0]).not.toContainEqual({ kind: 'touchingBall' });
    });

    // WPBSA Section 3 Rule 1(e): snookers needed when the points left are not enough
    it('frame ball and snookers required', () => {
        const white = ball('white', 0, 0);
        const pink = ball('pink', 30, 0);
        const black = ball('black', -30, 0);
        // 13 left: the player at the table leads by 8, the pink leaves the opponent 15 behind with 7 left
        const notes = ruleset.getNotes(state(0, colorOn('pink')), context(ballSet(white, pink, black), [58, 50]), 'aiming');
        expect(notes[0]).toEqual([{ kind: 'frameBall' }]);
        expect(notes[1]).toEqual([]);

        const behind = ruleset.getNotes(state(0, colorOn('pink')), context(ballSet(white, pink, black), [40, 60]), 'aiming');
        expect(behind[0]).toEqual([{ kind: 'snookersRequired', count: 2 }]);
    });
});
