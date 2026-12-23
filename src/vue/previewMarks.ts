import type { SnookrGame } from '../classes/SnookrGame';
import type { SnookrRenderer } from '../classes/SnookrRenderer';
import { Point } from '../classes/Point';

const GOLD = '#f2c94c';
const BLUE = '#7fb6ff';
const INK = 'rgba(255, 255, 255, 0.6)';

/**
 * What makes the game different, shown on its table on the welcome screen (SNKR-128), in table units.
 */
export interface PreviewMarks {
    /** One pocket: the pockets of the players (WPA 12.4), by the index of the pocket */
    pockets: { pocket: number; color: string }[];
    /** Bank pool: the path off a cushion, and the ball at the end of it */
    bank: { path: Point[]; ghost: Point } | null;
}

/** The foot pockets in the order of createPoolTable */
const FOOT_RIGHT = 2;
const FOOT_LEFT = 3;

/**
 * Where the cue ball stands on the preview, null: at its home. In bank pool to the side and nearer to the head cushion
 * (in hand above the head string, WPA 13.3), so that the path off the cushion stays away from the side pocket.
 */
export function previewCueBall(game: string, { x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }): Point | null {
    return game === 'bank' ? Point.create(x0 + 0.72 * (x1 - x0), y0 + 0.86 * (y1 - y0)) : null;
}

/**
 * Where the ball of the apex stands on the preview, null: in the rack. In straight pool beside the rack of fourteen, as
 * when the balls are racked again during the game with the fifteenth left on the table (WPA 7.4).
 */
export function previewApexBall(game: string, { x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }): Point | null {
    return game === 'straight' ? Point.create(x0 + 0.63 * (x1 - x0), y0 + 0.264 * (y1 - y0)) : null;
}

/** The ball at the apex of the rack: the nearest one to the head cushion (the big y) */
export function apexOf<B extends { getPosition(): Point }>(objectBalls: B[]): B {
    return objectBalls.reduce((nearest, ball) => ball.getPosition().getY() > nearest.getPosition().getY() ? ball : nearest);
}

/**
 * The marks of the game, null when it has none.
 */
export function previewMarks(game: string, { table, cueBall, objectBalls }: {
    table: { x1: number; objectBallRadius: number };
    cueBall: Point;
    objectBalls: { getPosition(): Point }[];
}): PreviewMarks | null {
    const none: PreviewMarks = { pockets: [], bank: null };
    if (game === 'onepocket') {
        return { ...none, pockets: [{ pocket: FOOT_RIGHT, color: GOLD }, { pocket: FOOT_LEFT, color: BLUE }] };
    }
    if (game === 'bank') {
        const apex = apexOf(objectBalls).getPosition();
        const bx = table.x1 - table.objectBallRadius;
        const by = cueBall.getY() + (apex.getY() - cueBall.getY()) * (bx - cueBall.getX()) / (2 * bx - apex.getX() - cueBall.getX());
        const bounce = Point.create(bx, by);
        const ghost = apex.translate(apex.createVectorTo(bounce).normalize(2 * table.objectBallRadius));
        return { ...none, bank: { path: [cueBall, bounce, ghost], ghost } };
    }
    return null;
}

/** Draws the marks of the game over the table painted by the renderer */
export function paintPreviewMarks(renderer: SnookrRenderer, shown: SnookrGame, game: string): void {
    const context = renderer.canvasElement?.getContext('2d');
    const layout = shown.getTable().getPoolLayout();
    if (!context || !layout) {
        return;
    }
    const marks = previewMarks(game, {
        table: layout,
        cueBall: shown.getCueBall().getPosition(),
        objectBalls: shown.getBallSet().only('pool').map(ball => ball),
    });
    if (!marks) {
        return;
    }
    const pots = shown.getTable().getTablePots().getPots();
    const radius = renderer.getScreenSize(layout.objectBallRadius);
    const at = (point: Point): [number, number] => {
        const position = renderer.getScreenPosition(point);
        return [position.getX(), position.getY()];
    };
    const circle = ([x, y]: [number, number], r: number): void => {
        context.beginPath();
        context.arc(x, y, r, 0, 2 * Math.PI);
    };

    context.save();
    marks.pockets.forEach(({ pocket, color }) => {
        circle(at(pots[pocket].getCenter()), renderer.getScreenSize(pots[pocket].getRadius()));
        context.strokeStyle = color;
        context.lineWidth = Math.max(2.5, 0.3 * radius);
        context.stroke();
    });

    if (marks.bank) {
        context.strokeStyle = INK;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.lineWidth = Math.max(1.5, 0.14 * radius);
        context.setLineDash([0.48 * radius, 0.4 * radius]);
        context.beginPath();
        marks.bank.path.forEach((point, index) => index ? context.lineTo(...at(point)) : context.moveTo(...at(point)));
        context.stroke();
        context.setLineDash([]);
        circle(at(marks.bank.ghost), radius);
        context.stroke();
    }
    context.restore();
}
