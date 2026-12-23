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
    /** 10-ball without the early ten: the 10 pocketed early comes back to the table (WPA 6.7, 6.8) */
    spottedTen: { pocket: number; ten: Point } | null;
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
 * The marks of the game, null when it has none.
 *
 * @param variant the variant of the rules (snookrPoolGames)
 */
export function previewMarks(game: string, variant: string, { table, cueBall, objectBalls }: {
    table: { x1: number; objectBallRadius: number };
    cueBall: Point;
    objectBalls: { number: number | null; position: Point }[];
}): PreviewMarks | null {
    const none: PreviewMarks = { pockets: [], bank: null, spottedTen: null };
    if (game === 'onepocket') {
        return { ...none, pockets: [{ pocket: FOOT_RIGHT, color: GOLD }, { pocket: FOOT_LEFT, color: BLUE }] };
    }
    if (game === 'bank') {
        // the apex of the rack: the ball nearest to the head cushion (the big y)
        const apex = objectBalls.reduce((nearest, ball) => ball.position.getY() > nearest.position.getY() ? ball : nearest).position;
        const bx = table.x1 - table.objectBallRadius;
        const by = cueBall.getY() + (apex.getY() - cueBall.getY()) * (bx - cueBall.getX()) / (2 * bx - apex.getX() - cueBall.getX());
        const bounce = Point.create(bx, by);
        const ghost = apex.translate(apex.createVectorTo(bounce).normalize(2 * table.objectBallRadius));
        return { ...none, bank: { path: [cueBall, bounce, ghost], ghost } };
    }
    const ten = objectBalls.find(ball => ball.number === 10);
    if (game === '10ball' && variant !== 'early' && ten) {
        return { ...none, spottedTen: { pocket: FOOT_RIGHT, ten: ten.position } };
    }
    return null;
}

/** Draws the marks of the game over the table painted by the renderer */
export function paintPreviewMarks(renderer: SnookrRenderer, shown: SnookrGame, game: string, variant: string): void {
    const context = renderer.canvasElement?.getContext('2d');
    const layout = shown.getTable().getPoolLayout();
    if (!context || !layout) {
        return;
    }
    const marks = previewMarks(game, variant, {
        table: layout,
        cueBall: shown.getCueBall().getPosition(),
        objectBalls: shown.getBallSet().only('pool').map(ball => ({ number: ball.getBallNumber(), position: ball.getPosition() })),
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

    if (marks.spottedTen) {
        const pocket = pots[marks.spottedTen.pocket].getCenter();
        paintSpottedTen(context, at(pocket), at(marks.spottedTen.ten), radius);
    }
    context.restore();
}

/** The ghost of the 10 in the pocket and a gold arrow from it back to the 10 in the rack, bulging away from the rack */
function paintSpottedTen(context: CanvasRenderingContext2D, [px, py]: [number, number], [tx, ty]: [number, number], radius: number): void {
    context.beginPath();
    context.arc(px, py, radius, 0, 2 * Math.PI);
    context.fillStyle = 'rgba(0, 0, 0, 0.55)';
    context.fill();
    context.strokeStyle = GOLD;
    context.lineWidth = Math.max(1.5, 0.16 * radius);
    context.setLineDash([0.32 * radius, 0.22 * radius]);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = GOLD;
    context.font = `800 ${0.92 * radius}px system-ui, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('10', px, py + 0.06 * radius);

    // to the side of the rack turned to the pocket
    const endX = tx;
    const endY = ty + Math.sign(py - ty) * radius * 3.4;
    const [dx, dy] = [endX - px, endY - py];
    const [qx, qy] = [(px + endX) / 2 + dy * 0.15, (py + endY) / 2 - dx * 0.15];
    const start = Math.hypot(qx - px, qy - py);
    const end = Math.hypot(endX - qx, endY - qy);
    const [ux, uy] = [(endX - qx) / end, (endY - qy) / end];
    const head = radius;
    const [hx, hy] = [endX - ux * head * 0.8, endY - uy * head * 0.8];
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(px + (qx - px) / start * radius * 1.4, py + (qy - py) / start * radius * 1.4);
    context.quadraticCurveTo(qx, qy, hx, hy);
    context.stroke();
    context.beginPath();
    context.moveTo(endX, endY);
    context.lineTo(hx - uy * head * 0.55, hy + ux * head * 0.55);
    context.lineTo(hx + uy * head * 0.55, hy - ux * head * 0.55);
    context.closePath();
    context.fill();
}
