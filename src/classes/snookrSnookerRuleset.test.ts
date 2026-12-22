import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import type { RulesContext } from './SnookrRuleset';
import { SNOOKER_SHOOTOUT, SNOOKER_SIX_REDS, SnookrSnookerRuleset } from './SnookrSnookerRuleset';
import type { SnookrShotData } from './SnookrShotData';
import { MAX_MISSES } from './snookrFoulOptions';
import { ball, ballSet, R, shot } from './testing';

const ruleset = new SnookrSnookerRuleset();

function context(balls: SnookrBallSet, scores: [number, number] = [0, 0]): RulesContext {
    return { balls, cueBall: balls.first('white') as SnookrBall, scores, names: ['Ala', 'Ola'] };
}

function state(rule: SnookrRuleExpectingRed | SnookrRuleExpectingColor | SnookrRuleExpectingAnyColor | SnookrRuleFreeBall, missCount = 0) {
    return { player: rule.getPlayer(), rule, missCount };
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
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0)), shot({ firstTouched: t.red, potted: [t.red] }), context(t.balls));
        expect(outcome.points).toEqual([1, 0]);
        expect(outcome.winner).toBe(null);
        expect(outcome.question).toBe(null);
        expect(outcome.choices).toHaveLength(1);
        expect(outcome.choices[0].state.player).toBe(0);
        expect(outcome.choices[0].state.rule).toBeInstanceOf(SnookrRuleExpectingAnyColor);
        expect(outcome.choices[0].cueBallInHand).toBe(false);
    });

    // WPBSA Section 3 Rule 3(j): the turn ends without a pot
    it('a shot without a pot passes the turn without a question', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0)), shot({ firstTouched: t.red }), context(t.balls));
        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.question).toBe(null);
        expect(outcome.choices[0].state.player).toBe(1);
    });

    // WPBSA Section 3 Rule 1(d): penalty points are added to the opponent's score
    it('the penalty goes to the opponent', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0)), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.points).toEqual([0, 5]);
    });

    // WPBSA Section 3 Rule 10(f): after an in-off the next stroke is played from in-hand
    it('after an in-off the cue ball comes back in hand', () => {
        const t = openTable();
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0)), shot({ firstTouched: t.red, potted: [t.white] }), context(t.balls));
        expect(outcome.ballsToRespot.first('white')).toBe(t.white);
        expect(outcome.choices.every(choice => choice.cueBallInHand)).toBe(true);
    });

    // WPBSA Section 3 Rule 8(c)(i): playing away from a touching ball on is no foul
    it('playing away from a touching ball on is judged as hitting it', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0)), shot({ touching: [red] }), context(ballSet(white, red)));
        expect(outcome.points).toEqual([0, 0]);
        expect(outcome.question).toBe(null);
    });

    // WPBSA Section 3 Rule 12(b)(ii) and Rule 11(a)(viii): snookered by the nominated free ball
    it('leaving the opponent snookered behind the free ball is a foul', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 10, 0);
        const red = ball('red', 20, 0);
        const shotData = shot({ firstTouched: blue });
        const outcome = ruleset.evaluate(state(new SnookrRuleFreeBall(0, 'red')), shotData, context(ballSet(white, blue, red)));
        expect(shotData.isFreeBallSnooker()).toBe(true);
        expect(outcome.points).toEqual([0, 4]);
        expect(outcome.question).not.toBe(null);
    });

    it('judges the shot while the balls roll', () => {
        const t = openTable();
        const red = state(new SnookrRuleExpectingRed(0));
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
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0)), shot({ firstTouched: t.blue }), context(t.balls));

        expect(outcome.question?.title).toBe('Faul: Ala · decyduje Ola');
        expect(outcome.question?.description).toBe('Najpierw trafiona: niebieska, grana: czerwona.\nOla: +5 pkt');
        expect(outcome.choices.map(choice => choice.label)).toEqual([
            'Ola gra: czerwona',
            'Ala gra ponownie z tej pozycji: czerwona',
            `Miss 1/${MAX_MISSES}: bile wracają, Ala gra ponownie`,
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
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0), MAX_MISSES), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.choices.some(choice => choice.restoreBalls)).toBe(false);
    });

    // WPBSA Section 3 Rule 14(a)(i): no miss when a player required penalty points before or as a result of the stroke
    it('no miss when a player needs snookers before or after the foul', () => {
        const white = ball('white', 0, 0);
        const pink = ball('pink', 30, 0);
        const black = ball('black', -30, 0);
        const balls = ballSet(white, pink, black);
        const pinkOn = state(new SnookrRuleExpectingColor(0, 'pink'));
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
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingRed(0)), shot({ firstTouched: t.red, potted: [t.white] }), context(t.balls));
        expect(outcome.choices[0].label).toBe('Ola gra: czerwona, bila w ręku');
    });
});

describe('snooker ruleset: end of the frame', () => {
    // WPBSA Section 3 Rule 4(a) and Rule 1(f)(i): the last black ends the frame, the higher score wins
    it('potting the last black ends the frame', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingColor(1, 'black')), shot({ firstTouched: black, potted: [black] }), context(ballSet(white, black), [40, 50]));
        expect(outcome.points).toEqual([0, 7]);
        expect(outcome.winner).toBe(1);
    });

    // WPBSA Section 3 Rule 4(a): a foul on the last black ends the frame too
    it('a foul on the last black ends the frame', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingColor(0, 'black')), shot(), context(ballSet(white, black), [50, 50]));
        expect(outcome.points).toEqual([0, 7]);
        expect(outcome.winner).toBe(1);
    });

    // WPBSA Section 3 Rule 4(b): on a tie the Black is spotted, lots are drawn, the next player plays from in-hand
    it('a tie: the black is re-spotted and a drawn player plays with the cue ball in hand', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const outcome = ruleset.evaluate(state(new SnookrRuleExpectingColor(0, 'black')), shot({ firstTouched: black, potted: [black] }), context(ballSet(white, black), [10, 17]));

        expect(outcome.winner).toBe(null);
        expect(outcome.ballsToRespot.map(respotted => respotted.getBallType()).sort()).toEqual(['black', 'white']);
        expect(outcome.question?.title).toBe('Remis 17:17 · gra o czarną');
        expect(outcome.choices).toHaveLength(1);
        const [choice] = outcome.choices;
        expect(choice.cueBallInHand).toBe(true);
        expect(choice.state.rule.toString()).toBe('SnookrRuleExpectingColor: black');
    });
});

describe('Six Reds Snooker', () => {
    const sixReds = new SnookrSnookerRuleset(SNOOKER_SIX_REDS);

    // WPBSA Section 3 Rule 19(a), (b): five misses in a row, the warning after the fourth
    it('the fourth miss is put back with a warning', () => {
        const t = openTable();
        const outcome = sixReds.evaluate(state(new SnookrRuleExpectingRed(0), 3), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.choices.map(choice => choice.label)).toContain('Miss 4/5: bile wracają, Ala gra ponownie');
        expect(outcome.question?.description).toBe('Najpierw trafiona: niebieska, grana: czerwona.\nOla: +5 pkt\nOstrzeżenie: przy kolejnym missie Ola może zagrać białą z dowolnego miejsca.');
        // snooker: three misses
        expect(ruleset.evaluate(state(new SnookrRuleExpectingRed(0), 3), shot({ firstTouched: t.blue }), context(t.balls)).choices).toHaveLength(2);
    });

    // WPBSA Section 3 Rule 19(b)(i)-(iii): at the fifth miss the balls are not put back; the other player may play
    // from the position, ask the offender to, or play the cue ball from anywhere (without the free ball)
    it('at the fifth miss the cue ball from anywhere', () => {
        const t = openTable();
        const outcome = sixReds.evaluate(state(new SnookrRuleExpectingRed(0), 4), shot({ firstTouched: t.blue }), context(t.balls));
        expect(outcome.choices.map(choice => choice.label)).toEqual([
            'Ola gra: czerwona',
            'Ala gra ponownie z tej pozycji: czerwona',
            'Miss 5/5: Ola gra z białą w ręku na całym stole: czerwona',
        ]);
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
        const outcome = sixReds.evaluate(state(new SnookrRuleExpectingAnyColor(0)), foul, context(balls));
        expect(outcome.points).toEqual([0, 5]);
        expect(outcome.question?.description).toBe('Zgłoszona bila (niebieska) zasnookerowała przeciwnika.\nOla: +5 pkt');

        // the colour potted: no foul; snooker: no such foul
        blue.setPotted();
        expect(sixReds.evaluate(state(new SnookrRuleExpectingAnyColor(0)), shot({ nominated: blue, firstTouched: blue, potted: [blue] }), context(balls)).points).toEqual([5, 0]);
        blue.setPotted(false);
        expect(ruleset.evaluate(state(new SnookrRuleExpectingAnyColor(0)), shot({ nominated: blue, firstTouched: blue }), context(balls)).points).toEqual([0, 0]);
    });
});

describe('Snooker Shootout', () => {
    const shootOut = new SnookrSnookerRuleset(SNOOKER_SHOOTOUT);

    /** The shot with a ball reaching a cushion at the point */
    function withCushion(shotData: SnookrShotData, cushionBall: SnookrBall, x = 0, y = 0): SnookrShotData {
        shotData.getLog().add([{ type: 'cushion', ball: cushionBall, element: 0, position: Point.create(x, y) }]);
        return shotData;
    }

    // Snooker Shootout R1, R3: ten minutes a frame, 15 seconds a shot, 10 in the last five minutes; snooker has none
    it('the frame clock and the shot clock', () => {
        const red0 = state(new SnookrRuleExpectingRed(0));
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
        const outcome = shootOut.evaluate(state(new SnookrRuleExpectingRed(0)), withCushion(shot({ firstTouched: t.blue }), t.blue), context(t.balls));

        expect(outcome.points).toEqual([0, 5]);
        expect(outcome.question?.title).toBe('Faul: Ala');
        expect(outcome.question?.description).toBe('Najpierw trafiona: niebieska, grana: czerwona.\nOla: +5 pkt, bila w ręku na całym stole');
        expect(outcome.choices).toHaveLength(1);
        const [choice] = outcome.choices;
        expect(choice).toMatchObject({ cueBallInHand: true, state: { player: 1, inHandAnywhere: true } });
        expect(shootOut.cueBallZone(choice.state)).toBe('anywhere');
        expect(shootOut.cueBallZone(state(new SnookrRuleExpectingRed(0)))).toBe('D');
    });

    // Snooker Shootout R17: no ball to a cushion and no pot - five points or the value of the ball on
    it('a stroke without a cushion or a pot is a foul', () => {
        const t = openTable();
        const red0 = state(new SnookrRuleExpectingRed(0));
        const noCushion = shootOut.evaluate(red0, shot({ firstTouched: t.red }), context(t.balls));
        expect(noCushion.points).toEqual([0, 5]);
        expect(noCushion.question?.description).toBe('Żadna bila nie doszła do bandy ani do łuzy.\nOla: +5 pkt, bila w ręku na całym stole');

        const pink0 = state(new SnookrRuleExpectingColor(0, 'pink'));
        const pink = ball('pink', 30, 0);
        expect(shootOut.evaluate(pink0, shot({ firstTouched: pink }), context(ballSet(t.white, pink, t.black))).points).toEqual([0, 6]);

        const withRail = shootOut.evaluate(red0, withCushion(shot({ firstTouched: t.red }), t.red), context(t.balls));
        expect(withRail.points).toEqual([0, 0]);
        expect(withRail.question).toBeNull();
        // snooker has no such foul
        expect(ruleset.evaluate(red0, shot({ firstTouched: t.red }), context(t.balls)).points).toEqual([0, 0]);
    });

    // Snooker Shootout R16: the time foul - five points or the value of the ball on, the cue ball in hand
    it('the shot clock runs out: a time foul', () => {
        const t = openTable();
        const outcome = shootOut.timeFoul(state(new SnookrRuleExpectingRed(0)), context(t.balls));
        expect(outcome.points).toEqual([0, 5]);
        expect(outcome.question?.description).toBe('Czas na uderzenie minął.\nOla: +5 pkt, bila w ręku na całym stole');
        expect(outcome.choices[0]).toMatchObject({ cueBallInHand: true, state: { player: 1, inHandAnywhere: true } });

        expect(shootOut.timeFoul(state(new SnookrRuleExpectingColor(1, 'black')), context(ballSet(t.white, t.black))).points).toEqual([7, 0]);
    });

    // Snooker Shootout R13, R14: with the black alone the first foul ends the frame, even at a tie - then the decider
    it('a foul on the last black ends the frame; a tie goes to the blue ball decider', () => {
        const white = ball('white', 0, 0);
        const black = ball('black', 10, 0);
        const blue = ball('blue', 0, 50);
        blue.setPotted();
        const balls = ballSet(white, black, blue);
        // the cue ball misses the black
        const lost = shootOut.evaluate(state(new SnookrRuleExpectingColor(0, 'black')), withCushion(shot(), white), context(balls, [20, 30]));
        expect(lost.winner).toBe(1);

        const tie = shootOut.evaluate(state(new SnookrRuleExpectingColor(0, 'black')), shot({ firstTouched: black }), context(balls, [37, 30]));
        expect(tie.winner).toBeNull();
        expect(tie.question?.title).toBe('Remis po ostatniej czarnej · 37:37 · dogrywka na niebieską');
        expect(tie.choices[0].state.decider).toEqual({ attempts: [0, 0], pots: [0, 0] });
        expect(tie.choices[0].respotOnly?.map(respotted => respotted.getBallType()).sort()).toEqual(['blue', 'white']);
    });

    // Snooker Shootout R1, R14: when the time is up the higher score wins, a tie goes to the decider
    it('the time is up', () => {
        const t = openTable();
        const red0 = state(new SnookrRuleExpectingRed(0));
        const won = shootOut.timeUp(red0, context(t.balls, [12, 30]));
        expect(won.winner).toBe(1);
        expect(won.question?.title).toBe('Koniec czasu · 12:30');

        const tie = shootOut.timeUp(red0, context(t.balls, [30, 30]));
        expect(tie.winner).toBeNull();
        expect(tie.choices[0].cueBallInHand).toBe(true);
        expect(tie.choices[0].state.rule.toString()).toBe('SnookrRuleExpectingColor: blue');
        expect(tie.choices[0].respotOnly?.count()).toBe(2);
    });

    // Snooker Shootout R14: alternate attempts, the blue potted directly; the first to pot more from an equal number
    // of attempts wins; a cushion away from the jaws of the pocket does not score
    it('the blue ball decider', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 0, 50);
        const balls = ballSet(white, blue);
        const first = { ...state(new SnookrRuleExpectingColor(0, 'blue')), decider: { attempts: [0, 0] as [number, number], pots: [0, 0] as [number, number] } };

        const potted = shootOut.evaluate(first, shot({ firstTouched: blue, potted: [blue] }), context(balls));
        expect(potted.winner).toBeNull();
        expect(potted.question?.title).toBe('Dogrywka: Ala: wbita · 1:0');
        expect(potted.choices[0]).toMatchObject({ cueBallInHand: true, restoreBalls: true, state: { player: 1, decider: { attempts: [1, 0], pots: [1, 0] } } });

        const second = potted.choices[0].state;
        blue.setPotted(false);
        const missed = shootOut.evaluate(second, withCushion(shot({ firstTouched: blue, potted: [blue] }), blue, 0, 20), context(balls));
        expect(missed.winner).toBe(0);
        expect(missed.question?.description).toBe('Frejma wygrywa Ala.');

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
        const red0 = state(new SnookrRuleExpectingRed(0));
        expect(ruleset.getNotes(red0, context(balls), 'aiming')[0]).toEqual([{ text: 'Snooker', tone: 'warning' }]);
        expect(ruleset.getNotes(red0, context(balls), 'inHand')[0]).toEqual([]);
    });

    // WPBSA Section 2 Rule 13 and Section 3 Rule 12: free ball
    it('free ball instead of snooker', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        const blue = ball('blue', 10, 0);
        expect(ruleset.getNotes(state(new SnookrRuleFreeBall(1, 'red')), context(ballSet(white, red, blue)), 'aiming')[1]).toEqual([{ text: 'Free ball', tone: 'good' }]);
    });

    // WPBSA Section 3 Rule 8(a): touching ball, shown only while the player aims
    it('touching ball while aiming', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        const balls = ballSet(white, red);
        const red0 = state(new SnookrRuleExpectingRed(0));
        expect(ruleset.getNotes(red0, context(balls), 'aiming')[0]).toContainEqual({ text: 'Bila styczna', tone: 'warning' });
        expect(ruleset.getNotes(red0, context(balls), 'rolling')[0]).not.toContainEqual({ text: 'Bila styczna', tone: 'warning' });
    });

    // WPBSA Section 3 Rule 1(e): snookers needed when the points left are not enough
    it('frame ball and snookers required', () => {
        const white = ball('white', 0, 0);
        const pink = ball('pink', 30, 0);
        const black = ball('black', -30, 0);
        // 13 left: the player at the table leads by 8, the pink leaves the opponent 15 behind with 7 left
        const notes = ruleset.getNotes(state(new SnookrRuleExpectingColor(0, 'pink')), context(ballSet(white, pink, black), [58, 50]), 'aiming');
        expect(notes[0]).toEqual([{ text: 'Frame ball', tone: 'gold' }]);
        expect(notes[1]).toEqual([]);

        const behind = ruleset.getNotes(state(new SnookrRuleExpectingColor(0, 'pink')), context(ballSet(white, pink, black), [40, 60]), 'aiming');
        expect(behind[0]).toEqual([{ text: 'Potrzebne snookery:', value: 2 }]);
    });
});
