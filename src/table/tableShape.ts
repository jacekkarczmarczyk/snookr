import { TableBoundaryPoint } from '../physics/TableBoundaryPoint';
import { TablePot } from '../physics/TablePot';
import type { Game } from './Game';

/**
 * The table as the balls feel it (SNKR-195), plain data for the record of a match: the same shot on the same shape goes
 * the same way, whatever becomes of the tables of the game. The lines and the spots are not in it, they do not move
 * the balls.
 */
export interface TableShape {
    width: number;
    length: number;
    /** The points of the boundary, round the table: x, y and how far from the point its arc begins (0: a corner) */
    boundary: [number, number, number][];
    /** The pockets: x, y, the radius */
    pockets: [number, number, number][];
    /** The height of the nose of the cushions over the centre of the ball, in its radii */
    cushionNose: number;
    /** The radii of the cue ball and of the other ones */
    balls: { cue: number; object: number };
}

/** What the drawing of the table needs (tableArtwork, tableLooks) */
const BOUNDARY_POINTS = 28;
const POCKETS = 6;

export function getTableShape(game: Game): TableShape {
    const cueBall = game.getCueBall();
    const other = game.getBallSet().not(cueBall).first();
    return {
        width: game.getTableWidth(),
        length: game.getTableLength(),
        boundary: game.getTableBoundary().getBoundaryPoints().map(point => [point.getX(), point.getY(), point.getD()]),
        pockets: game.getTablePots().getPots().map(pot => [pot.getCenter().getX(), pot.getCenter().getY(), pot.getRadius()]),
        cushionNose: game.getPhysics().getSetting('cushionNose'),
        balls: { cue: cueBall.getBallRadius(), object: (other ?? cueBall).getBallRadius() },
    };
}

/** The balls stay where they are */
export function setTableShape(game: Game, { width, length, boundary, pockets, cushionNose, balls }: TableShape): void {
    game.setTableSize(width, length);
    game.setTableBoundaryPoints(boundary.map(([x, y, d]) => new TableBoundaryPoint(x, y, d)));
    game.setTablePots(pockets.map(([x, y, radius]) => new TablePot(x, y, radius)));
    game.setPhysicsSettings({ maxShotPower: game.getPhysics().getSetting('maxShotPower'), cushionNose });
    game.getBallSet().forEach(ball => ball.setBallRadius(ball === game.getCueBall() ? balls.cue : balls.object));
}

/** Data from a file: a table that can be played on and drawn */
export function isTableShape(data: unknown): data is TableShape {
    const shape = data as Partial<TableShape> | null | undefined;
    const isNumber = (value: unknown): boolean => Number.isFinite(value);
    const areTriples = (list: unknown, count: number): boolean => Array.isArray(list) && list.length === count
        && list.every(each => Array.isArray(each) && each.length === 3 && each.every(isNumber));
    return !!shape && typeof shape === 'object'
        && [shape.width, shape.length, shape.cushionNose, shape.balls?.cue, shape.balls?.object].every(isNumber)
        && areTriples(shape.boundary, BOUNDARY_POINTS) && areTriples(shape.pockets, POCKETS);
}
