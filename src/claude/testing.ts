import { Point } from '../classes/Point';
import { SnookrBall } from '../classes/SnookrBall';
import type { BallType } from '../classes/SnookrBall';
import { SnookrBallSet } from '../classes/SnookrBallSet';
import { SnookrGame } from '../classes/SnookrGame';
import { SnookrTableBoundaryPoint } from '../classes/SnookrTableBoundaryPoint';
import { SnookrTablePot } from '../classes/SnookrTablePot';
import { createSnookerRuleset } from '../classes/snookrSnookerGames';

/**
 * A snooker table of the tests 100 × 200 (the cushions at 5 and 95, 5 and 195), the D around (50, 160) towards the
 * baulk end, the white in the D, two reds, the yellow and the blue (the ids 0 – 4).
 */
export function snookerGame(): SnookrGame {
    const game = new SnookrGame();
    game.setTableSize(100, 200);
    game.setDCenter(Point.create(50, 160));
    game.setDRadius(10);
    game.setTableBoundaryPoints([[5, 5], [95, 5], [95, 195], [5, 195]].map(([x, y]) => new SnookrTableBoundaryPoint(x, y, 0)));
    game.setTablePots([[5, 5], [95, 5], [5, 100], [95, 100], [5, 195], [95, 195]].map(([x, y]) => new SnookrTablePot(x, y, 3)));
    const ball = (type: BallType, x: number, y: number) => new SnookrBall(1, type, Point.create(x, y));
    game.setBallSet(new SnookrBallSet([ball('white', 50, 165), ball('red', 50, 40), ball('red', 60, 40), ball('yellow', 40, 160), ball('blue', 50, 100)]));
    game.setRuleset(createSnookerRuleset());
    return game;
}
