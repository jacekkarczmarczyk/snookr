import { describe, expect, it } from 'vitest';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import type { Game } from '../table/Game';
import { eyeError, nearCutErrorOf, turnShot } from './eyeError';
import { seededRandom } from '../players/levels';
import { playShot } from '../shots/simulateShot';
import { snookerGame } from '../table/testing';
import type { ApiExecutedShot, XY } from '../api/types';

/** The snooker table with the cue ball and one more ball */
function table(cue: XY, ball: XY): Game {
    const game = snookerGame();
    game.setBallSet(new TableBallSet([
        new TableBall(1, 'white', Point.create(cue.x, cue.y)),
        new TableBall(1, 'red', Point.create(ball.x, ball.y)),
    ]));
    return game;
}

const CUE = { x: 50, y: 140 };
const shot = (x: number, y: number, power = 30): ApiExecutedShot => ({ aimAt: { x, y }, power, spin: { forward: 0, side: 0 } });

function deviation(values: number[]): number {
    return Math.sqrt(values.reduce((sum, each) => sum + each ** 2, 0) / values.length);
}

function errors(game: Game, asked: ApiExecutedShot, sigma: number, count = 60): number[] {
    const random = seededRandom(7);
    return Array.from({ length: count }, () => eyeError(game, asked, sigma, random));
}

/** A kick off one cushion (or more): off a side one (askew), or straight up and down the table into the ball */
function kickAt(game: Game, askew = true, cushions = 1): ApiExecutedShot {
    for (let degrees = 0; degrees < 360; degrees += 0.5) {
        const asked = turnShot(CUE, shot(CUE.x + 30, CUE.y), degrees);
        const events = playShot(game, asked).shotData.getLog().getEvents();
        const first = events.findIndex(event => event.type === 'balls');
        const cushion = events[0];
        if (first === cushions && cushion.type === 'cushion' && Math.abs(cushion.position.getX() - CUE.x) > 20 === askew) {
            return asked;
        }
    }
    throw new Error('no kick');
}

describe('the error of the eye (SNKR-139)', () => {
    it('leaves a straight shot alone, without a throw of the dice', () => {
        const game = table(CUE, { x: 50, y: 100 });
        const random = () => {
            throw new Error('no dice');
        };
        expect(eyeError(game, shot(50, 100), 3, random)).toBe(0);
    });

    it('gives nothing to a player without the error', () => {
        const game = table(CUE, { x: 50, y: 100 });
        expect(eyeError(game, kickAt(game), 0, seededRandom(1))).toBe(0);
    });

    it('is small when the ball goes straight into the cushion and back: easy to judge', () => {
        const game = table(CUE, { x: 50, y: 100 });
        expect(deviation(errors(game, kickAt(game, false), 1))).toBeLessThan(0.25 * deviation(errors(game, kickAt(game), 1)));
    });

    it('turns the aim of a kick, twice as much for twice the error, to both sides, the balls stay where they are', () => {
        const game = table(CUE, { x: 50, y: 100 });
        const asked = kickAt(game);
        const small = errors(game, asked, 0.5);
        const big = errors(game, asked, 1);

        expect(deviation(small)).toBeGreaterThan(0.05);
        expect(deviation(big) / deviation(small)).toBeCloseTo(2, 1);
        expect(small.some(each => each > 0) && small.some(each => each < 0)).toBe(true);
        expect(game.getCueBall().getPosition().getX()).toBe(CUE.x);
    });

    it('is much bigger off two cushions than off one (SNKR-143)', () => {
        const game = table(CUE, { x: 50, y: 100 });
        const missOf = (asked: ApiExecutedShot) => deviation(errors(game, asked, 0.2, 200));
        expect(missOf(kickAt(game, true, 2))).toBeGreaterThan(1.5 * missOf(kickAt(game)));
    });

    it('turns the aim by about what makes the ball miss by the error of the angle times the way from the cushion', () => {
        const game = table(CUE, { x: 50, y: 100 });
        const asked = kickAt(game);
        const events = playShot(game, asked).shotData.getLog().getEvents();
        const cushion = events[0].type === 'cushion' ? events[0].position : null;
        const contact = events[1].type === 'balls' ? events[1].position1 : null;
        const way = Math.hypot(contact!.getX() - cushion!.getX(), contact!.getY() - cushion!.getY());
        const before = Math.hypot(cushion!.getX() - CUE.x, cushion!.getY() - CUE.y);
        // the error grows with the angle to the cushion (1 at 45°); a turn of the aim moves the end by the whole way
        const askew = Math.atan2(Math.abs(cushion!.getY() - CUE.y), Math.abs(cushion!.getX() - CUE.x)) / (Math.PI / 4);
        const expected = askew * way / (way + before);
        const turn = deviation(errors(game, asked, 1, 400));
        expect(turn).toBeGreaterThan(0.5 * expected);
        expect(turn).toBeLessThan(1.6 * expected);
    });
});

describe('the error of the eye at a near cut (SNKR-146)', () => {
    /** The usual turn of the aim (degrees) and the usual error of the direction of the ball it makes, for the gap (diameters) and the cut */
    function near(gap: number, cut: number, sigma = 1): { turn: number; ball: number } {
        const angle = cut * Math.PI / 180;
        // the cue ball comes up the table (down in y) to the ghost ball, the ball goes off to the side by the cut
        const way = -2 * Math.cos(angle) + 2 * Math.sqrt((gap + 1) ** 2 - Math.sin(angle) ** 2);
        const ghost = { x: CUE.x, y: CUE.y - way };
        const ball = { x: ghost.x + 2 * Math.sin(angle), y: ghost.y - 2 * Math.cos(angle) };
        const game = table(CUE, ball);
        const random = seededRandom(7);
        const turns = Array.from({ length: 400 }, () => nearCutErrorOf(game, shot(CUE.x, CUE.y - 30), sigma, random));
        const directions = turns.map(turn => {
            const { aimAt } = turnShot(CUE, shot(CUE.x, CUE.y - 30), turn);
            const [dx, dy] = [(aimAt.x - CUE.x) / 30, (aimAt.y - CUE.y) / 30];
            const [x, y] = [ball.x - CUE.x, ball.y - CUE.y];
            const off = dx * y - dy * x;
            return (Math.asin(off / 2) + Math.atan2(dy, dx) + Math.PI / 2 - angle) * 180 / Math.PI;
        });
        return { turn: deviation(turns), ball: deviation(directions) };
    }

    it('leaves the straight pots and the shots from farther away alone, without a throw of the dice', () => {
        const random = () => {
            throw new Error('no dice');
        };
        expect(nearCutErrorOf(table(CUE, { x: CUE.x, y: CUE.y - 2.5 }), shot(CUE.x, CUE.y - 30), 2, random)).toBe(0);
        expect(nearCutErrorOf(table(CUE, { x: CUE.x + 1.4, y: CUE.y - 6 }), shot(CUE.x, CUE.y - 30), 2, random)).toBe(0);
        // no ball on the way
        expect(nearCutErrorOf(table(CUE, { x: CUE.x + 3, y: CUE.y }), shot(CUE.x, CUE.y - 30), 2, random)).toBe(0);
    });

    it('sends the ball off by more the nearer the cue ball, the bigger the cut and the weaker the eye', () => {
        expect(near(0.5, 45).ball).toBeCloseTo(3 * (1 - 0.5 / 1.5) * Math.SQRT1_2, 0);
        expect(near(0.25, 45).ball).toBeGreaterThan(1.1 * near(0.5, 45).ball);
        expect(near(0.5, 45).ball).toBeGreaterThan(1.8 * near(1, 45).ball);
        expect(near(0.5, 45).ball).toBeGreaterThan(1.8 * near(0.5, 20).ball);
        expect(near(0.5, 30, 2).ball / near(0.5, 30, 1).ball).toBeCloseTo(2, 1);
        expect(near(0.5, 45, 0).turn).toBe(0);
    });
});
