import { beforeEach, describe, expect, it } from 'vitest';
import { isBallOn, isBallOnHitFirst, isFoulPot } from './ballOn';
import type { SnookerBallOn, Turn } from './ballOn';
import { SnookerRuleset } from './SnookerRuleset';
import { getFouls } from './fouls';
import { nextTurn } from './nextTurn';
import { getBallsToRespot, getPoints } from './points';
import { isSnookered, leavesSnookerBehindNominatedBall } from './snookered';
import { applyPlayingAway, getPushedBall, getTouchingBalls } from '../touchingBall';
import { ANY_COLOR, ball, ballSet, colorOn, freeBallOn, position, R, RED, shot } from '../testing';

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

function turn(player: number, ballOn: SnookerBallOn): Turn {
    return { player, ballOn };
}

function result(ballOn: SnookerBallOn, shotData: ReturnType<typeof shot>, balls: ReturnType<typeof openTable>) {
    return { points: getPoints(ballOn, shotData), next: nextTurn(turn(0, ballOn), shotData, balls.all()) };
}

function playingAway(ballOn: SnookerBallOn, shotData: ReturnType<typeof shot>): void {
    applyPlayingAway({ isBallOn: ball => isBallOn(ballOn, ball) }, shotData);
}

describe('ball on: red', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    // WPBSA Section 3 Rule 3(h)(i): after a Red the same player plays a colour of their choice
    it('potting a red scores 1 and the player plays a colour', () => {
        const { points, next } = result(RED, shot({ firstTouched: t.red, potted: [t.red] }), t);
        expect(points).toBe(1);
        expect(next).toEqual(turn(0, ANY_COLOR));
    });

    // WPBSA Section 3 Rule 3(g): each Red potted in the same stroke is scored
    it('two reds in one shot score 2', () => {
        expect(getPoints(RED, shot({ firstTouched: t.red, potted: [t.red, t.red2] }))).toBe(2);
    });

    // WPBSA Section 3 Rule 3(j): if the striker fails to pot a ball, they leave the table
    it('hitting a red without a pot passes the turn', () => {
        const { points, next } = result(RED, shot({ firstTouched: t.red }), t);
        expect(points).toBe(0);
        expect(next).toEqual(turn(1, RED));
    });

    // WPBSA Section 3 Rule 11(a)(vi): failing to contact any object ball, value of the ball on (at least 4)
    it('missing every ball is a foul of 4', () => {
        const shotData = shot();
        const { points, next } = result(RED, shotData, t);
        expect(points).toBe(-4);
        expect(isBallOnHitFirst(RED, shotData)).toBe(false);
        expect(next).toEqual(turn(1, RED));
    });

    // WPBSA Section 3 Rule 11(b)(iv): first hitting a ball not on, value of the ball on or the ball concerned
    it('hitting the pink first is a foul of 6', () => {
        expect(getPoints(RED, shot({ firstTouched: t.pink }))).toBe(-6);
    });

    // WPBSA Section 3 Rule 11(b)(iii) (ball not on pocketed) and Rule 7 (the colour is spotted)
    it('potting the black with the red is a foul of 7 and the black comes back', () => {
        const shotData = shot({ firstTouched: t.red, potted: [t.red, t.black] });
        expect(getPoints(RED, shotData)).toBe(-7);
        expect(getBallsToRespot(RED, shotData).map(b => b.getBallType())).toEqual(['black']);
    });

    // WPBSA Section 3 Rule 11(a)(vii) (cue-ball pocketed) and Rule 10(f) (next stroke from in-hand)
    it('an in-off is a foul of 4 with the cue ball in hand', () => {
        const shotData = shot({ firstTouched: t.red, potted: [t.white] });
        expect(getPoints(RED, shotData)).toBe(-4);
        expect(getBallsToRespot(RED, shotData).first('white')).toBe(t.white);
    });
});

describe('ball on: a colour after a red', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    // WPBSA Section 3 Rule 3(h)(i)-(ii): the colour after a Red is scored and spotted, then Reds and colours alternately
    it('potting the blue scores 5, the blue comes back and the player plays a red', () => {
        const shotData = shot({ firstTouched: t.blue, potted: [t.blue] });
        expect(getPoints(ANY_COLOR, shotData)).toBe(5);
        expect(getBallsToRespot(ANY_COLOR, shotData).first('blue')).toBe(t.blue);
        expect(nextTurn(turn(0, ANY_COLOR), shotData, t.all())).toEqual(turn(0, RED));
    });

    // WPBSA Section 3 Rule 3(h)(ii)-(iii): after the colour that follows the last Red, the colours in ascending order
    it('after the last red the colours follow from the yellow', () => {
        t.red.setPotted();
        t.red2.setPotted();
        const next = nextTurn(turn(0, ANY_COLOR), shot({ firstTouched: t.pink, potted: [t.pink] }), t.all());
        expect(next).toEqual(turn(0, colorOn('yellow')));
    });

    // WPBSA Section 3 Rule 11(b)(iv): first hitting a ball not on
    it('hitting a red first is a foul of 4', () => {
        expect(getPoints(ANY_COLOR, shot({ firstTouched: t.red }))).toBe(-4);
    });

    // WPBSA Section 3 Rule 11(b)(iii): a ball not on pocketed, value of the ball on or the ball concerned
    it('potting another colour than the one hit is a foul of the higher value', () => {
        expect(getPoints(ANY_COLOR, shot({ firstTouched: t.blue, potted: [t.pink] }))).toBe(-6);
    });

    // WPBSA Section 2 Rule 12, Section 3 Rule 12(a): a ball is nominated after a red and on a free ball only
    it('a colour is nominated after a red', () => {
        const ruleset = new SnookerRuleset();
        const start = ruleset.startFrame(0, t.all());
        expect(ruleset.callOptions(start)).toBeNull();
        expect(ruleset.callOptions({ ...start, ballOn: ANY_COLOR })).toEqual({ pocket: false, safety: false });
        expect(ruleset.callOptions({ ...start, ballOn: freeBallOn('red') })).toEqual({ pocket: false, safety: false });
    });

    // WPBSA Section 2 Rule 12: the nominated ball is the ball the striker undertakes to hit first
    it('the nominated colour hit first and potted scores', () => {
        const shotData = shot({ nominated: t.pink, firstTouched: t.pink, potted: [t.pink] });
        expect(getPoints(ANY_COLOR, shotData)).toBe(6);
        expect(isBallOnHitFirst(ANY_COLOR, shotData)).toBe(true);
    });

    // WPBSA Section 3 Rule 11(b)(iv): first hitting a ball other than the nominated one, the higher value
    it('hitting another colour than the nominated one is a foul of the higher value', () => {
        expect(getPoints(ANY_COLOR, shot({ nominated: t.blue, firstTouched: t.yellow }))).toBe(-5);
        expect(getPoints(ANY_COLOR, shot({ nominated: t.yellow, firstTouched: t.black }))).toBe(-7);
        expect(isBallOnHitFirst(ANY_COLOR, shot({ nominated: t.blue, firstTouched: t.yellow }))).toBe(false);
    });

    // WPBSA Section 3 Rule 11(a)(vi): no ball hit, the value of the ball on (the nominated colour)
    it('missing every ball after nominating the black is a foul of 7', () => {
        expect(getPoints(ANY_COLOR, shot({ nominated: t.black }))).toBe(-7);
    });

    // WPBSA Section 3 Rule 11(b)(iii): potting a ball other than the nominated one
    it('potting the pink after nominating and hitting the blue is a foul of 6', () => {
        const shotData = shot({ nominated: t.blue, firstTouched: t.blue, potted: [t.pink] });
        expect(getPoints(ANY_COLOR, shotData)).toBe(-6);
        expect(isFoulPot(ANY_COLOR, t.pink, shotData)).toBe(true);
    });
});

describe('ball on: a colour in the clearance', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    // WPBSA Section 3 Rule 3(h)(iii): the colours stay off the table and the next colour is on
    it('potting the pink scores 6 and the player plays the black', () => {
        const { points, next } = result(colorOn('pink'), shot({ firstTouched: t.pink, potted: [t.pink] }), t);
        expect(points).toBe(6);
        expect(next).toEqual(turn(0, colorOn('black')));
    });

    // WPBSA Section 3 Rule 4(a): with the Black only, the first pot or foul ends the frame
    it('potting the last black ends the frame', () => {
        const { points, next } = result(colorOn('black'), shot({ firstTouched: t.black, potted: [t.black] }), t);
        expect(points).toBe(7);
        expect(next).toBeNull();
    });

    // WPBSA Section 3 Rule 4(a) and Rule 11(a)(vi)
    it('a foul on the last black ends the frame with 7 for the opponent', () => {
        const { points, next } = result(colorOn('black'), shot(), t);
        expect(points).toBe(-7);
        expect(next).toBeNull();
    });

    // WPBSA Section 3 Rule 3(j)
    it('hitting the black without a pot passes the turn on the black', () => {
        const { points, next } = result(colorOn('black'), shot({ firstTouched: t.black }), t);
        expect(points).toBe(0);
        expect(next).toEqual(turn(1, colorOn('black')));
    });
});

describe('initial ball on', () => {
    const ruleset = new SnookerRuleset();

    // WPBSA Section 3 Rule 3(g): until all Reds are off the table, Red is the ball on for the first stroke of a turn
    it('a frame with reds starts with a red', () => {
        const start = ruleset.startFrame(1, ballSet(ball('white'), ball('red', 10), ball('black', 20)));
        expect(start).toMatchObject(turn(1, RED));
    });

    // WPBSA Section 3 Rule 3(h)(iii): without reds the colours are on in ascending order of their value
    it('the black ball game starts with the black', () => {
        expect(ruleset.startFrame(0, ballSet(ball('white'), ball('black', 20))).ballOn).toEqual(colorOn('black'));
    });
});

describe('free ball', () => {
    // WPBSA Section 3 Rule 12(a)(ii) and 12(c): the free ball acquires the value of the ball on and is spotted
    it('the nominated ball counts as the ball on', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 10, 0);
        const red = ball('red', 20, 0);
        const shotData = shot({ firstTouched: blue, potted: [blue] });
        expect(getPoints(freeBallOn('red'), shotData)).toBe(1);
        // the nominated colour comes back
        expect(getBallsToRespot(freeBallOn('red'), shotData).first('blue')).toBe(blue);
        expect(nextTurn(turn(0, freeBallOn('red')), shotData, ballSet(white, red))).toEqual(turn(0, ANY_COLOR));
    });

    // WPBSA Section 3 Rule 10(e): no points for any ball pocketed in a foul stroke
    it('after a foul the colour on comes back too', () => {
        const yellow = ball('yellow', 10, 0);
        const shotData = shot({ firstTouched: yellow, potted: [yellow], pushed: yellow, touching: [yellow] });
        expect(getPoints(freeBallOn('yellow'), shotData)).toBeLessThan(0);
        expect(getBallsToRespot(freeBallOn('yellow'), shotData).first('yellow')).toBe(yellow);
    });

    // WPBSA Section 3 Rule 3(h)(iii): the colours are on in ascending order - a foul on a free ball does not change the
    // ball on
    it('after a foul on a free ball in the clearance the same colour is on', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 0, 50);
        const pink = ball('pink', 0, -50);
        const black = ball('black', 30, -40);
        const inOff = shot({ nominated: pink, firstTouched: pink, potted: [white] });
        expect(getPoints(freeBallOn('blue'), inOff)).toBe(-5);
        expect(nextTurn(turn(0, freeBallOn('blue')), inOff, ballSet(blue, pink, black))).toEqual(turn(1, colorOn('blue')));
    });

    // WPBSA Section 3 Rule 12(b)(i) and Rule 11(b)(iv): the nominated free ball must be hit first (or a ball on)
    it('hitting another ball than the nominated free ball is a foul', () => {
        const blue = ball('blue', 10, 0);
        const pink = ball('pink', 0, 10);
        const red = ball('red', 20, 0);
        const wrong = shot({ nominated: blue, firstTouched: pink });
        expect(getPoints(freeBallOn('red'), wrong)).toBe(-6);
        expect(isBallOnHitFirst(freeBallOn('red'), wrong)).toBe(false);
        // a ball on hit first instead is legal
        expect(getPoints(freeBallOn('red'), shot({ nominated: blue, firstTouched: red }))).toBe(0);
    });

    // WPBSA Section 3 Rule 12(a)(ii), 12(c): the nominated free ball potted scores the value of the ball on
    it('the called free ball potted scores, another ball potted is a foul', () => {
        const blue = ball('blue', 10, 0);
        expect(getPoints(freeBallOn('yellow'), shot({ nominated: blue, firstTouched: blue, potted: [blue] }))).toBe(2);
        const black = ball('black', 0, 10);
        const blue2 = ball('blue', 10, 0);
        expect(getPoints(freeBallOn('yellow'), shot({ nominated: blue2, firstTouched: blue2, potted: [black] }))).toBe(-7);
    });

    // WPBSA Section 3 Rule 12(d): the ball on potted after the nominated free ball was hit first is scored and stays
    // off the table
    it('the ball on potted off the free ball scores', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 10, 0);
        const yellow = ball('yellow', 20, 0);
        const green = ball('green', 0, 20);
        const shotData = shot({ nominated: blue, firstTouched: blue, potted: [yellow] });
        expect(getPoints(freeBallOn('yellow'), shotData)).toBe(2);
        expect(getBallsToRespot(freeBallOn('yellow'), shotData).count()).toBe(0);
        expect(nextTurn(turn(0, freeBallOn('yellow')), shotData, ballSet(white, blue, green))).toEqual(turn(0, colorOn('green')));

        // the free ball and the ball on hit simultaneously, without a call
        const red = ball('red', 30, 0);
        const simultaneous = shot({ firstTouched: blue, potted: [red] });
        expect(getPoints(freeBallOn('red'), simultaneous)).toBe(1);
        expect(nextTurn(turn(0, freeBallOn('red')), simultaneous, ballSet(white, blue))).toEqual(turn(0, ANY_COLOR));
    });

    // WPBSA Section 3 Rule 12(e): both potted - only the ball on is scored unless it is a red, then each ball; the free
    // ball is spotted, the ball on stays off the table
    it('the free ball and the ball on potted together', () => {
        const white = ball('white', 0, 0);
        const blue = ball('blue', 10, 0);
        const yellow = ball('yellow', 20, 0);
        const green = ball('green', 0, 20);
        const both = shot({ nominated: blue, firstTouched: blue, potted: [blue, yellow] });
        expect(getPoints(freeBallOn('yellow'), both)).toBe(2);
        expect(getBallsToRespot(freeBallOn('yellow'), both).first('blue')).toBe(blue);
        expect(getBallsToRespot(freeBallOn('yellow'), both).first('yellow')).toBeUndefined();
        expect(nextTurn(turn(0, freeBallOn('yellow')), both, ballSet(white, green))).toEqual(turn(0, colorOn('green')));

        // the last black on: the frame is over
        const black = ball('black', 20, 0);
        const onBlack = shot({ nominated: blue, firstTouched: blue, potted: [blue, black] });
        expect(getPoints(freeBallOn('black'), onBlack)).toBe(7);
        expect(nextTurn(turn(0, freeBallOn('black')), onBlack, ballSet(white))).toBeNull();

        const red = ball('red', 30, 0);
        const reds = shot({ nominated: blue, firstTouched: blue, potted: [blue, red] });
        expect(getPoints(freeBallOn('red'), reds)).toBe(2);
        expect(getBallsToRespot(freeBallOn('red'), reds).first('blue')).toBe(blue);
        expect(getBallsToRespot(freeBallOn('red'), reds).first('red')).toBeUndefined();
    });

    // WPBSA Section 3 Rule 12(b)(ii) and Rule 11(a)(viii): snookered by the nominated free ball
    describe('leaving the opponent snookered behind the nominated ball', () => {
        function leavesSnooker(ballOn: SnookerBallOn, shotData: ReturnType<typeof shot>, balls: ReturnType<typeof ballSet>): boolean {
            return leavesSnookerBehindNominatedBall(ballOn, shotData, balls, nextTurn(turn(0, ballOn), shotData, balls)?.ballOn ?? null);
        }

        it('is a foul of the value of the ball on', () => {
            const white = ball('white', 0, 0);
            const blue = ball('blue', 10, 0);
            const red = ball('red', 20, 0);
            const shotData = shot({ firstTouched: blue });

            expect(leavesSnooker(freeBallOn('red'), shotData, ballSet(white, blue, red))).toBe(true);
            shotData.setFreeBallSnooker(true);
            expect(getPoints(freeBallOn('red'), shotData)).toBe(-4);
            expect(getFouls(freeBallOn('red'), shotData)).toEqual([{ kind: 'snookeredBehindNominated', ball: blue, freeBall: true }]);
        });

        it('is not a foul when another ball snookers', () => {
            const white = ball('white', 0, 0);
            const blue = ball('blue', 0, 30);
            const green = ball('green', 10, 0);
            const red = ball('red', 20, 0);
            expect(leavesSnooker(freeBallOn('red'), shot({ firstTouched: blue }), ballSet(white, blue, green, red))).toBe(false);
        });

        // WPBSA Section 3 Rule 12(b)(ii): except when only Pink and Black remain
        it('is not a foul when only the pink and the black are left', () => {
            const white = ball('white', 0, 0);
            const black = ball('black', 10, 0);
            const pink = ball('pink', 20, 0);
            expect(leavesSnooker(freeBallOn('pink'), shot({ firstTouched: black }), ballSet(white, black, pink))).toBe(false);
        });

        it('is not a foul when the ball on itself was hit', () => {
            const white = ball('white', 0, 0);
            const red = ball('red', 10, 0);
            const red2 = ball('red', 20, 0);
            const blue = ball('blue', 15, 0);
            expect(leavesSnooker(freeBallOn('red'), shot({ firstTouched: red }), ballSet(white, red, blue, red2))).toBe(false);
        });
    });
});

// WPBSA Section 2 Rule 17: the ball on cannot be hit at both extreme edges because of a ball not on
describe('snookered', () => {
    it('the ball on hidden behind a ball not on', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        expect(isSnookered(ballSet(white, red, ball('blue', 10, 0)), ballSet(red))).toBe(true);
        // half of the red is still visible: both its edges cannot be hit
        expect(isSnookered(ballSet(white, red, ball('blue', 10, 1.5 * R)), ballSet(red))).toBe(true);
        expect(isSnookered(ballSet(white, red, ball('blue', 10, 5 * R)), ballSet(red))).toBe(false);
    });

    it('another ball on does not snooker', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        const red2 = ball('red', 10, 0);
        expect(isSnookered(ballSet(white, red, red2), ballSet(red, red2))).toBe(false);
    });

    it('not snookered while one ball on is open', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 20, 0);
        const red2 = ball('red', 0, 20);
        expect(isSnookered(ballSet(white, red, red2, ball('blue', 10, 0)), ballSet(red, red2))).toBe(false);
    });
});

describe('touching ball', () => {
    // WPBSA Section 3 Rule 8(a): TOUCHING BALL
    it('balls in contact or a hair apart are touching, potted ones are not', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        const blue = ball('blue', 0, 2 * R * 1.005);
        const pink = ball('pink', 0, -2 * R * 1.05);
        const black = ball('black', -2 * R, 0).setPotted();
        expect(getTouchingBalls(white, ballSet(white, red, blue, pink, black))).toEqual([red, blue]);
    });

    // WPBSA Section 3 Rule 8(b): play away from the touching ball without moving it
    it('a shot into the touching ball moves it, a shot away does not', () => {
        const white = ball('white', 0, 0);
        const red = ball('red', 2 * R, 0);
        expect(getPushedBall(white, [red], position(1, 0.5))).toBe(red);
        expect(getPushedBall(white, [red], position(-1, 0.5))).toBe(null);
        expect(getPushedBall(white, [red], position(0, 1))).toBe(null);
    });

    // WPBSA Section 3 Rule 8(b) and Rule 11(b)(v): a push stroke, value of the ball on or the ball concerned
    it('moving the touching ball is a foul of the higher value', () => {
        const red = ball('red', 2 * R, 0);
        const pink = ball('pink', 2 * R, 0);

        const pushRed = shot({ firstTouched: red, touching: [red], pushed: red });
        expect(getPoints(RED, pushRed)).toBe(-4);
        // the red was the ball on: no miss
        expect(isBallOnHitFirst(RED, pushRed)).toBe(true);
        expect(getFouls(RED, pushRed)).toEqual([{ kind: 'pushedTouching', ball: red }]);

        expect(getPoints(RED, shot({ firstTouched: pink, touching: [pink], pushed: pink }))).toBe(-6);
        expect(getPoints(colorOn('black'), shot({ firstTouched: pink, touching: [pink], pushed: pink }))).toBe(-7);
    });

    // WPBSA Section 3 Rule 10(e) and Rule 11(b)(v)
    it('potting a ball with a push stroke does not score', () => {
        const red = ball('red', 2 * R, 0);
        expect(getPoints(RED, shot({ firstTouched: red, potted: [red], touching: [red], pushed: red }))).toBe(-4);
    });

    // WPBSA Section 3 Rule 8(c)(i): no penalty when the touching ball is on
    it('playing away from a touching ball on counts as hitting it', () => {
        const red = ball('red', 2 * R, 0);
        const shotData = shot({ touching: [red] });
        playingAway(RED, shotData);
        expect(isBallOnHitFirst(RED, shotData)).toBe(true);
        expect(getPoints(RED, shotData)).toBe(0);
    });

    // WPBSA Section 3 Rule 8(d) and Rule 11(a)(vi)
    it('playing away from a touching ball not on without hitting the ball on is a foul', () => {
        const blue = ball('blue', 2 * R, 0);
        const shotData = shot({ touching: [blue] });
        playingAway(RED, shotData);
        expect(shotData.getFirstTouched()).toBe(null);
        expect(getPoints(RED, shotData)).toBe(-4);
    });

    it('playing away and hitting another ball first is judged as usual', () => {
        const red = ball('red', 2 * R, 0);
        const blue = ball('blue', 20, 0);
        const shotData = shot({ firstTouched: blue, touching: [red] });
        playingAway(RED, shotData);
        expect(shotData.getFirstTouched()).toBe(blue);
        expect(getPoints(RED, shotData)).toBe(-5);
    });
});

// WPBSA Section 3 Rule 11: the fouls of a stroke
describe('fouls', () => {
    let t: ReturnType<typeof openTable>;
    beforeEach(() => t = openTable());

    it.each<[string, () => ReturnType<typeof shot>, () => ReturnType<typeof getFouls>]>([
        ['no ball hit', () => shot(), () => [{ kind: 'noBallHit' }]],
        ['wrong ball first', () => shot({ firstTouched: t.blue }), () => [{ kind: 'wrongBallFirst', hit: t.blue, ballOn: RED }]],
        ['in-off', () => shot({ firstTouched: t.red, potted: [t.white] }), () => [{ kind: 'cueBallPotted' }]],
        ['wrong pot', () => shot({ firstTouched: t.red, potted: [t.pink] }), () => [{ kind: 'wrongPot', balls: [t.pink] }]],
    ])('%s', (_name, makeShot, fouls) => {
        expect(getFouls(RED, makeShot())).toEqual(fouls());
    });
});
