import { describe, expect, it } from 'vitest';
import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { TableBoundaryPoint } from '../physics/TableBoundaryPoint';
import { TablePot } from '../physics/TablePot';
import { Game } from '../table/Game';
import { createPoolTable } from '../table/poolTable';
import pool from '../../public/games/pool.json';
import type { ApiCall, XY } from '../api/types';
import { pocketAim } from './pocketAim';
import { shotCourse } from './shotCourse';
import { playShot } from './simulateShot';
import { serializeTable } from './thoughtWays';

/** The shot of the cue ball played by the physics on a 9 ft table with the 6: what is told of it */
function course(cue: XY, six: XY, aimAt: XY, power: number, call: ApiCall | null = null): string[] {
    const table = createPoolTable('9');
    const game = new Game();
    game.setPhysicsSettings(pool.physicsSettings);
    game.setTableSize(table.width, table.length);
    game.setTableBoundaryPoints(table.boundaryPoints.map(({ position, d }) => new TableBoundaryPoint(position.x, position.y, d)));
    game.setTablePots(table.pots.map(({ center, radius }) => new TablePot(center.x, center.y, radius)));
    game.getTable().setPoolLayout(table.layout);
    const radius = table.layout.objectBallRadius;
    game.setBallSet(new TableBallSet([new TableBall(table.layout.cueBallRadius, 'white', Point.create(cue.x, cue.y), 0), new TableBall(radius, 'pool', Point.create(six.x, six.y), 6)]));
    const { copies, shotData } = playShot(game, { aimAt, power });    return shotCourse({
        events: shotData.getLog().getEvents(),
        idOf: ball => copies.indexOf(ball),
        balls: copies.map((ball, id) => ({ id, type: ball.getBallType(), number: ball.getBallNumber(), x: ball.getPosition().getX(), y: ball.getPosition().getY(), radius, potted: ball.isPotted(), legalFirst: false })),
        names: ['0', '6'],
        table: serializeTable(game),
        call,
    });
}

const { layout, width, length, boundaryPoints, pots } = createPoolTable('9');
const table = (() => {
    const game = new Game();
    game.setTableSize(width, length);
    game.setTableBoundaryPoints(boundaryPoints.map(({ position, d }) => new TableBoundaryPoint(position.x, position.y, d)));
    game.setTablePots(pots.map(({ center, radius }) => new TablePot(center.x, center.y, radius)));
    game.getTable().setPoolLayout(layout);
    return serializeTable(game);
})();
const corner = table.pockets.find(({ along, across }) => along === 'left' && across === 'bottom')!;
const other = table.pockets.find(({ along, across }) => along === 'right' && across === 'top')!;
const six = { x: layout.x0 + 20, y: layout.y0 + 20 };
const goal = pocketAim(six, corner.mouth!, layout.objectBallRadius);

/** Straight behind the 6 on its way to the point */
function straight(to: XY, power: number, call: ApiCall | null = null): string[] {
    const way = Math.hypot(to.x - six.x, to.y - six.y);
    const [ux, uy] = [(to.x - six.x) / way, (to.y - six.y) / way];
    const cue = { x: six.x - ux * 12, y: six.y - uy * 12 };
    return course(cue, six, six, power, call);
}
/** On the lower cushion so many diameters of the ball from where the jaw of the corner pocket begins */
const beside = (diameters: number): XY => {
    const tip = Math.max(corner.mouth!.from.y, corner.mouth!.to.y);
    return { x: layout.x0 + layout.objectBallRadius, y: tip + diameters * 2 * layout.objectBallRadius };
};

describe('how the balls went in a shot, for the commentator (SNKR-176)', () => {
    it('tells a pot that went in clean', () => {
        expect(straight(goal, 15)[0]).toBe('6 went in clean');
    });

    it('tells how near the pocket a miss was', () => {
        expect(straight(beside(0.6), 15)[0]).toBe('6 missed lb by a hair');
        expect(straight(beside(1.5), 15)[0]).toBe('6 missed lb by a ball');
        expect(straight(beside(2.5), 15)[0]).toBe('6 missed lb by two balls');
        // without a call a wide one may have been no attempt; with one it was
        expect(straight(beside(5), 5).join()).not.toContain('6 ');
        expect(straight(beside(5), 15, { ball: 1, pocket: corner.id })[0]).toBe('6 missed lb by far');
        expect(straight(beside(0.6), 15, { ball: 1, pocket: other.id })[0]).toBe('6 missed rt by far');
    });

    it('tells the jaw, a ball that stops short of the pocket, and nothing of a miss after a safety', () => {
        expect(straight(beside(-0.35), 15)[0]).toMatch(/^6 (hit the jaw of lb and stayed out|went in off the jaw)$/);
        expect(straight(beside(0.6), 15, { safety: true }).join()).not.toContain('missed');
        // a power of 5 leaves it half way, nearer with every step
        expect(straight(goal, 5)).toEqual([]);
        const powers = Array.from({ length: 20 }, (_, step) => 6 + step * 0.1);
        expect(powers.map(power => straight(goal, power)[0])).toContain('6 stopped short of lb');
    });

    it('counts the cushions of a bank and of the cue ball, before the contact and after it', () => {
        // between the side pocket and the corner
        const middle = { x: (layout.x0 + layout.x1) / 2, y: layout.y0 + (layout.y1 - layout.y0) * 0.7 };
        // straight at the upper cushion and back down to the ball
        const kick = course({ x: middle.x, y: middle.y }, { x: middle.x - 12, y: middle.y }, { x: layout.x1, y: middle.y }, 20);
        expect(kick).toContain('the cue ball off 1 cushion before it hit a ball');
        // the ball across the table and back into the opposite side: some of the angles pot it off the cushion
        const banks = Array.from({ length: 60 }, (_, step) => {
            const ball = { x: layout.x1 - 15, y: middle.y - 20 };
            const mirror = { x: layout.x1, y: ball.y + 5 + step * 0.25 };
            const way = Math.hypot(mirror.x - ball.x, mirror.y - ball.y);
            const cue = { x: ball.x - (mirror.x - ball.x) / way * 10, y: ball.y - (mirror.y - ball.y) / way * 10 };
            return course(cue, ball, ball, 25)[0] ?? '';
        });
        expect(banks.some(told => told.startsWith('6 went in off 1 cushion'))).toBe(true);
    });
});
