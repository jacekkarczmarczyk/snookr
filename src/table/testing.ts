import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import type { BallType } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import { Game } from './Game';
import { TableBoundaryPoint } from '../physics/TableBoundaryPoint';
import { TablePot } from '../physics/TablePot';
import { createSnookerRuleset } from './snookerGames';
import { createPoolTable } from './poolTable';
import type { TableShape } from './tableShape';

/** The table of a record of the tests: a 9 ft pool table */
export function recordedTable(): TableShape {
    const { width, length, boundaryPoints, pots, layout } = createPoolTable('9');
    return {
        width,
        length,
        boundary: boundaryPoints.map(({ position, d }) => [position.x, position.y, d]),
        pockets: pots.map(({ center, radius }) => [center.x, center.y, radius]),
        cushionNose: 0.28,
        balls: { cue: layout.cueBallRadius, object: layout.objectBallRadius },
    };
}

/**
 * A snooker table of the tests 100 × 200 (the cushions at 5 and 95, 5 and 195), the D around (50, 160) towards the
 * baulk end, the white in the D, two reds, the yellow and the blue (the ids 0 – 4).
 */
export function snookerGame(): Game {
    const game = new Game();
    game.setTableSize(100, 200);
    game.setDCenter(Point.create(50, 160));
    game.setDRadius(10);
    game.setTableBoundaryPoints([[5, 5], [95, 5], [95, 195], [5, 195]].map(([x, y]) => new TableBoundaryPoint(x, y, 0)));
    game.setTablePots([[5, 5], [95, 5], [5, 100], [95, 100], [5, 195], [95, 195]].map(([x, y]) => new TablePot(x, y, 3)));
    const ball = (type: BallType, x: number, y: number) => new TableBall(1, type, Point.create(x, y));
    game.setBallSet(new TableBallSet([ball('white', 50, 165), ball('red', 50, 40), ball('red', 60, 40), ball('yellow', 40, 160), ball('blue', 50, 100)]));
    game.setRuleset(createSnookerRuleset());
    return game;
}
