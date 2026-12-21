import { beforeEach, describe, expect, it } from 'vitest';
import { SnookrGame } from './SnookrGame';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFrameOver } from './SnookrRuleFrameOver';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import { describeFoul } from './snookrTexts';
import { applyPlayingAway, getPushedBall, getTouchingBalls } from './snookrTouchingBall';
import { ball, ballSet, R, shot } from './testing';
import { Vector } from './Vector';

/**
 * Open table: no ball is in the way of another, so no free ball is awarded after a foul.
 */
function openTable() {
    const white = ball('white', 0, 0);
    const red = ball('red', 50, 0);
    const red2 = ball('red', 50, 10);
    const yellow = ball('yellow', -50, 0);
    const blue = ball('blue', 0, 50);
    const pink = ball('pink', 0, -50);
    const black = ball('black', 30, -40);
    return { white, red, red2, yellow, blue, pink, black, all: () => ballSet(white, red, red2, yellow, blue, pink, black).unpotted() };
}

function result(rule: SnookrRule, shotData: ReturnType<typeof shot>, balls: ReturnType<typeof openTable>) {
    return { points: rule.getPoints(shotData), next: rule.getFollowingRule(shotData, balls.all()) };
}

describe('ball on: red', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    it('potting a red scores 1 and the player plays a colour', () => {
        const { points, next } = result(new SnookrRuleExpectingRed(0), shot({ firstTouched: t.red, potted: [t.red] }), t);
        expect(points).toBe(1);
        expect(next).toBeInstanceOf(SnookrRuleExpectingAnyColor);
        expect(next.getPlayer()).toBe(0);
    });

    it('two reds in one shot score 2', () => {
        expect(new SnookrRuleExpectingRed(0).getPoints(shot({ firstTouched: t.red, potted: [t.red, t.red2] }))).toBe(2);
    });

    it('hitting a red without a pot passes the turn', () => {
        const { points, next } = result(new SnookrRuleExpectingRed(0), shot({ firstTouched: t.red }), t);
        expect(points).toBe(0);
        expect(next).toBeInstanceOf(SnookrRuleExpectingRed);
        expect(next.getPlayer()).toBe(1);
    });

    it('missing every ball is a foul of 4', () => {
        const rule = new SnookrRuleExpectingRed(0);
        const shotData = shot();
        const { points, next } = result(rule, shotData, t);
        expect(points).toBe(-4);
        expect(rule.isBallOnHitFirst(shotData)).toBe(false);
        expect(next).toBeInstanceOf(SnookrRuleExpectingRed);
        expect(next.getPlayer()).toBe(1);
    });

    it('hitting the pink first is a foul of 6', () => {
        expect(new SnookrRuleExpectingRed(0).getPoints(shot({ firstTouched: t.pink }))).toBe(-6);
    });

    it('potting the black with the red is a foul of 7 and the black comes back', () => {
        const rule = new SnookrRuleExpectingRed(0);
        const shotData = shot({ firstTouched: t.red, potted: [t.red, t.black] });
        expect(rule.getPoints(shotData)).toBe(-7);
        expect(rule.getBallsToUnpot(shotData).map(b => b.getBallType())).toEqual(['black']);
    });

    it('an in-off is a foul of 4 with the cue ball in hand', () => {
        const rule = new SnookrRuleExpectingRed(0);
        const shotData = shot({ firstTouched: t.red, potted: [t.white] });
        expect(rule.getPoints(shotData)).toBe(-4);
        expect(rule.getBallsToUnpot(shotData).first('white')).toBe(t.white);
    });
});

describe('ball on: a colour after a red', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    it('potting the blue scores 5, the blue comes back and the player plays a red', () => {
        const rule = new SnookrRuleExpectingAnyColor(0);
        const shotData = shot({ firstTouched: t.blue, potted: [t.blue] });
        expect(rule.getPoints(shotData)).toBe(5);
        expect(rule.getBallsToUnpot(shotData).first('blue')).toBe(t.blue);
        const next = rule.getFollowingRule(shotData, t.all());
        expect(next).toBeInstanceOf(SnookrRuleExpectingRed);
        expect(next.getPlayer()).toBe(0);
    });

    it('after the last red the colours follow from the yellow', () => {
        t.red.setPotted();
        t.red2.setPotted();
        const next = new SnookrRuleExpectingAnyColor(0).getFollowingRule(shot({ firstTouched: t.pink, potted: [t.pink] }), t.all());
        expect(next.toString()).toBe('SnookrRuleExpectingColor: yellow');
    });

    it('hitting a red first is a foul of 4', () => {
        expect(new SnookrRuleExpectingAnyColor(0).getPoints(shot({ firstTouched: t.red }))).toBe(-4);
    });

    it('potting another colour than the one hit is a foul of the higher value', () => {
        expect(new SnookrRuleExpectingAnyColor(0).getPoints(shot({ firstTouched: t.blue, potted: [t.pink] }))).toBe(-6);
    });
});

describe('ball on: a colour in the clearance', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    it('potting the pink scores 6 and the player plays the black', () => {
        const { points, next } = result(new SnookrRuleExpectingColor(0, 'pink'), shot({ firstTouched: t.pink, potted: [t.pink] }), t);
        expect(points).toBe(6);
        expect(next.toString()).toBe('SnookrRuleExpectingColor: black');
        expect(next.getPlayer()).toBe(0);
    });

    it('potting the last black ends the frame', () => {
        const { points, next } = result(new SnookrRuleExpectingColor(0, 'black'), shot({ firstTouched: t.black, potted: [t.black] }), t);
        expect(points).toBe(7);
        expect(next).toBeInstanceOf(SnookrRuleFrameOver);
    });

    it('a foul on the last black ends the frame with 7 for the opponent', () => {
        const { points, next } = result(new SnookrRuleExpectingColor(0, 'black'), shot(), t);
        expect(points).toBe(-7);
        expect(next).toBeInstanceOf(SnookrRuleFrameOver);
    });

    it('hitting the black without a pot passes the turn on the black', () => {
        const { points, next } = result(new SnookrRuleExpectingColor(0, 'black'), shot({ firstTouched: t.black }), t);
        expect(points).toBe(0);
        expect(next.toString()).toBe('SnookrRuleExpectingColor: black');
        expect(next.getPlayer()).toBe(1);
    });
});

describe('initial rule', () => {
    it('a frame with reds starts with a red', () => {
        const game = new SnookrGame().setBallSet(ballSet(ball('white'), ball('red', 10), ball('black', 20)));
        expect(game.getInitialRule(1)).toBeInstanceOf(SnookrRuleExpectingRed);
        expect(game.getInitialRule(1).getPlayer()).toBe(1);
    });

    it('the black ball game starts with the black', () => {
        const game = new SnookrGame().setBallSet(ballSet(ball('white'), ball('black', 20)));
        expect(game.getInitialRule(0).toString()).toBe('SnookrRuleExpectingColor: black');
    });
});

describe('free ball', () => {
    it('the nominated ball counts as the ball on', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 10, 0);
        const red = ball('red', 20, 0);
        const rule = new SnookrRuleFreeBall(0, 'red');
        const shotData = shot({ firstTouched: blue, potted: [blue] });
        expect(rule.getPoints(shotData)).toBe(1);
        // the nominated colour comes back
        expect(rule.getBallsToUnpot(shotData).first('blue')).toBe(blue);
        expect(rule.getFollowingRule(shotData, ballSet(white, red))).toBeInstanceOf(SnookrRuleExpectingAnyColor);
    });

    it('after a foul the colour on comes back too', () => {
        const yellow = ball('yellow', 10, 0);
        const rule = new SnookrRuleFreeBall(0, 'yellow');
        const shotData = shot({ firstTouched: yellow, potted: [yellow], pushed: yellow, touching: [yellow] });
        expect(rule.getPoints(shotData)).toBeLessThan(0);
        expect(rule.getBallsToUnpot(shotData).first('yellow')).toBe(yellow);
    });

    describe('leaving the opponent snookered behind the nominated ball', () => {
        it('is a foul of the value of the ball on', () => {
            const white = ball('white', 0, 0);
            const blue = ball('blue', 10, 0);
            const red = ball('red', 20, 0);
            const rule = new SnookrRuleFreeBall(0, 'red');
            const shotData = shot({ firstTouched: blue });
            const next = rule.getFollowingRule(shotData, ballSet(white, blue, red));

            expect(rule.leavesSnookerBehindNominatedBall(shotData, ballSet(white, blue, red), next)).toBe(true);
            shotData.setFreeBallSnooker(true);
            expect(rule.getPoints(shotData)).toBe(-4);
            expect(describeFoul(rule, shotData)).toBe('Free ball (niebieska) zasnookerował przeciwnika');
        });

        it('is not a foul when another ball snookers', () => {
            const white = ball('white', 0, 0);
            const blue = ball('blue', 0, 30);
            const green = ball('green', 10, 0);
            const red = ball('red', 20, 0);
            const rule = new SnookrRuleFreeBall(0, 'red');
            const shotData = shot({ firstTouched: blue });
            const balls = ballSet(white, blue, green, red);
            expect(rule.leavesSnookerBehindNominatedBall(shotData, balls, rule.getFollowingRule(shotData, balls))).toBe(false);
        });

        it('is not a foul when only the pink and the black are left', () => {
            const white = ball('white', 0, 0);
            const black = ball('black', 10, 0);
            const pink = ball('pink', 20, 0);
            const rule = new SnookrRuleFreeBall(0, 'pink');
            const shotData = shot({ firstTouched: black });
            const balls = ballSet(white, black, pink);
            expect(rule.leavesSnookerBehindNominatedBall(shotData, balls, rule.getFollowingRule(shotData, balls))).toBe(false);
        });

        it('is not a foul when the ball on itself was hit', () => {
            const white = ball('white', 0, 0);
            const red = ball('red', 10, 0);
            const red2 = ball('red', 20, 0);
            const blue = ball('blue', 15, 0);
            const rule = new SnookrRuleFreeBall(0, 'red');
            const shotData = shot({ firstTouched: red });
            const balls = ballSet(white, red, blue, red2);
            expect(rule.leavesSnookerBehindNominatedBall(shotData, balls, rule.getFollowingRule(shotData, balls))).toBe(false);
        });
    });
});

describe('snookered', () => {
    it('the ball on hidden behind a ball not on', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        expect(SnookrRule.isSnookered(ballSet(white, red, ball('blue', 10, 0)), ballSet(red))).toBe(true);
        // half of the red is still visible: both its edges cannot be hit
        expect(SnookrRule.isSnookered(ballSet(white, red, ball('blue', 10, 1.5 * R)), ballSet(red))).toBe(true);
        expect(SnookrRule.isSnookered(ballSet(white, red, ball('blue', 10, 5 * R)), ballSet(red))).toBe(false);
    });

    it('another ball on does not snooker', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        const red2 = ball('red', 10, 0);
        expect(SnookrRule.isSnookered(ballSet(white, red, red2), ballSet(red, red2))).toBe(false);
    });

    it('not snookered while one ball on is open', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        const red2 = ball('red', 0, 20);
        expect(SnookrRule.isSnookered(ballSet(white, red, red2, ball('blue', 10, 0)), ballSet(red, red2))).toBe(false);
    });
});

describe('touching ball', () => {
    it('balls in contact or a hair apart are touching, potted ones are not', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        const blue = ball('blue', 0, 2 * R * 1.005);
        const pink = ball('pink', 0, -2 * R * 1.05);
        const black = ball('black', -2 * R, 0).setPotted();
        expect(getTouchingBalls(white, ballSet(white, red, blue, pink, black))).toEqual([red, blue]);
    });

    it('a shot into the touching ball moves it, a shot away does not', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        expect(getPushedBall(white, [red], Vector.create(1, 0.5))).toBe(red);
        expect(getPushedBall(white, [red], Vector.create(-1, 0.5))).toBe(null);
        expect(getPushedBall(white, [red], Vector.create(0, 1))).toBe(null);
    });

    it('moving the touching ball is a foul of the higher value', () => {
        const red = ball('red', 2 * R, 0);
        const pink = ball('pink', 2 * R, 0);
        const rule = new SnookrRuleExpectingRed(0);

        const pushRed = shot({ firstTouched: red, touching: [red], pushed: red });
        expect(rule.getPoints(pushRed)).toBe(-4);
        // the red was the ball on: no miss
        expect(rule.isBallOnHitFirst(pushRed)).toBe(true);
        expect(describeFoul(rule, pushRed)).toBe('Biała poruszyła styczną bilę (czerwona)');

        expect(rule.getPoints(shot({ firstTouched: pink, touching: [pink], pushed: pink }))).toBe(-6);
        expect(new SnookrRuleExpectingColor(0, 'black').getPoints(shot({ firstTouched: pink, touching: [pink], pushed: pink }))).toBe(-7);
    });

    it('potting a ball with a push stroke does not score', () => {
        const red = ball('red', 2 * R, 0);
        expect(new SnookrRuleExpectingRed(0).getPoints(shot({ firstTouched: red, potted: [red], touching: [red], pushed: red }))).toBe(-4);
    });

    it('playing away from a touching ball on counts as hitting it', () => {
        const red = ball('red', 2 * R, 0);
        const rule = new SnookrRuleExpectingRed(0);
        const shotData = shot({ touching: [red] });
        applyPlayingAway(rule, shotData);
        expect(rule.isBallOnHitFirst(shotData)).toBe(true);
        expect(rule.getPoints(shotData)).toBe(0);
    });

    it('playing away from a touching ball not on without hitting the ball on is a foul', () => {
        const blue = ball('blue', 2 * R, 0);
        const rule = new SnookrRuleExpectingRed(0);
        const shotData = shot({ touching: [blue] });
        applyPlayingAway(rule, shotData);
        expect(shotData.getFirstTouched()).toBe(null);
        expect(rule.getPoints(shotData)).toBe(-4);
    });

    it('playing away and hitting another ball first is judged as usual', () => {
        const red = ball('red', 2 * R, 0);
        const blue = ball('blue', 20, 0);
        const rule = new SnookrRuleExpectingRed(0);
        const shotData = shot({ firstTouched: blue, touching: [red] });
        applyPlayingAway(rule, shotData);
        expect(shotData.getFirstTouched()).toBe(blue);
        expect(rule.getPoints(shotData)).toBe(-5);
    });
});

describe('foul descriptions', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    it.each<[string, () => ReturnType<typeof shot>, string]>([
        ['no ball hit', () => shot(), 'Biała nie trafiła żadnej bili'],
        ['wrong ball first', () => shot({ firstTouched: t.blue }), 'Najpierw trafiona: niebieska, grana: czerwona'],
        ['in-off', () => shot({ firstTouched: t.red, potted: [t.white] }), 'Biała wpadła do łuzy'],
        ['wrong pot', () => shot({ firstTouched: t.red, potted: [t.pink] }), 'Wbita niewłaściwa bila: różowa'],
    ])('%s', (_name, makeShot, description) => {
        expect(describeFoul(new SnookrRuleExpectingRed(0), makeShot())).toBe(description);
    });
});
