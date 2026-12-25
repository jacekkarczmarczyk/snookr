import { describe, expect, it } from 'vitest';
import { snookerGame } from '../table/testing';
import { wayLength } from '../drawing/geometry';
import { AimPreview } from './AimPreview';
import { Point } from '../math/Point';
import { createPoolTable } from '../table/poolTable';

const NO_SPIN = { forward: 0, side: 0 };
/** The blue at (50, 100), straight ahead of the cue ball at (50, 165) */
const BLUE = { x: 50, y: 100 };
const YELLOW = { x: 40, y: 160 };

/** @param tick the clock goes on by it every time it is read (ms) */
function setUp(tick = 0) {
    let time = 0;
    const game = snookerGame();
    // not the opening break any more
    game.getBallSet().map(ball => ball)[1].setPosition(Point.create(30, 50));
    return { game, preview: new AimPreview(() => time += tick) };
}

describe('the shot a human aims (SNKR-170)', () => {
    it('the ways of the balls and the ghost ball at the one hit first, with the spin set', () => {
        const { game, preview } = setUp();
        const { thought, ghost } = preview.show(game, BLUE, NO_SPIN, 'streaks', 1000);
        expect(ghost!.getDistance(Point.create(50, 102))).toBeCloseTo(0);
        expect(thought.balls.map(({ ball }) => ball)).toEqual([game.getBallSet().map(ball => ball)[4]]);
        const end = (forward: number) => preview.show(game, BLUE, { forward, side: 0 }, 'streaks', 2000).thought.after.at(-1)!.y;
        // the draw brings it back to the baulk
        expect(end(-1)).toBeGreaterThan(end(1) + 5);
        // only the picture: no ball has moved
        expect(game.getCueBall().getPosition()).toEqual(Point.create(50, 165));
    });

    it('in the opening break only the cue ball, to the ball and after that', () => {
        const { thought, ghost } = new AimPreview(() => 0).show(snookerGame(), BLUE, { forward: 1, side: 0 }, 'streaks', 1000);
        expect(ghost!.getDistance(Point.create(50, 102))).toBeCloseTo(0);
        expect(thought.cue.at(-1)!.y).toBeCloseTo(102);
        expect(thought.balls).toEqual([]);
        // the topspin takes it on
        expect(thought.after.at(-1)!.y).toBeLessThan(95);
    });

    it('a pool break is shown as the hardest shot', () => {
        const rolled = (pool: boolean) => {
            const game = snookerGame();
            game.getTable().setPoolLayout(pool ? createPoolTable('9').layout : null);
            return wayLength(new AimPreview(() => 0).show(game, BLUE, { forward: 1, side: 0 }, 'streaks', 1000).thought.after);
        };
        expect(rolled(true)).toBeGreaterThan(2 * rolled(false));
    });

    it('comes up once and stays as the aim changes; the picture stands when all of it is seen', () => {
        const { game, preview } = setUp();
        const shown = (aimAt: typeof BLUE, now: number) => {
            const { thought, moving } = preview.show(game, aimAt, NO_SPIN, 'direction', now);
            return { shown: now - thought.since, moving };
        };
        expect(shown(BLUE, 1000)).toEqual({ shown: 0, moving: true });
        expect(shown(BLUE, 1100)).toEqual({ shown: 100, moving: true });
        expect(shown(YELLOW, 1500)).toEqual({ shown: 200, moving: false });
        preview.clear();
        expect(shown(YELLOW, 5000)).toEqual({ shown: 0, moving: true });
    });

    it('the lines stay drawn, the ghosts roll again and again', () => {
        const { game, preview } = setUp();
        const lines = [1000, 60000].map(now => preview.show(game, BLUE, NO_SPIN, 'lines', now));
        expect(lines.map(({ moving }) => moving)).toEqual([true, false]);

        const ghosts = Array.from({ length: 200 }, (_, index) => 70000 + 50 * index).map(now => {
            const { thought, moving } = preview.show(game, BLUE, NO_SPIN, 'ghosts', now);
            return { shown: now - thought.since, moving };
        });
        expect(ghosts.every(({ moving }) => moving)).toBe(true);
        expect(ghosts.filter(({ shown }, index) => index && shown < ghosts[index - 1].shown).length).toBeGreaterThan(1);
    });

    it('while the aim changes only what is found in a short time, the rest when it stands', () => {
        const { game, preview } = setUp(4);
        const way = (aimAt: typeof BLUE, now: number) => {
            const { thought, moving } = preview.show(game, aimAt, NO_SPIN, 'streaks', now);
            return { ball: game.getBallSet().map(ball => ball).indexOf(thought.balls[0].ball), places: thought.balls[0].way.length, moving };
        };
        const first = way(BLUE, 0);
        const next = way(YELLOW, 1000);
        expect(next).toMatchObject({ ball: 3, moving: true });
        expect(way(YELLOW, 1050)).toEqual(next);
        const whole = way(YELLOW, 1130);
        expect(whole).toMatchObject({ ball: 3, moving: false });
        expect(whole.places).toBeGreaterThan(next.places);
        expect(way(BLUE, 1140)).toEqual(first);
    });
});
