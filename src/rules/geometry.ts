import type { Ball, Position } from './ball';

export function distance(a: Position, b: Position): number {
    const dx = a.getX() - b.getX();
    const dy = a.getY() - b.getY();
    return Math.sqrt(dx * dx + dy * dy);
}

/**
 * The angle of the vector, 0 to 2 pi.
 */
function angleOf(x: number, y: number): number {
    const length = Math.sqrt(x * x + y * y);
    const angle = length ? Math.acos(x / length) : 0;
    return (angle && y < 0) ? (Math.PI * 2 - angle) : angle;
}

/** A ball where it stood */
export interface PlacedBall {
    position: Position;
    radius: number;
}

/** So many directions to each side of the middle of a target are tried */
const DIRECTIONS = 40;

/**
 * Whether the cue ball can hit at least a part of one of the targets in a straight line, before any other ball (the cushions
 * are not looked at).
 */
export function hasDirectPath(cueBall: PlacedBall, targets: readonly PlacedBall[], others: readonly PlacedBall[]): boolean {
    /** How far the cue ball rolls in the direction till it hits the ball */
    const way = (ball: PlacedBall, x: number, y: number): number => {
        const dx = ball.position.getX() - cueBall.position.getX();
        const dy = ball.position.getY() - cueBall.position.getY();
        const along = dx * x + dy * y;
        const left = (ball.radius + cueBall.radius) ** 2 - (dx * dx + dy * dy - along * along);
        return along > 0 && left > 0 ? along - Math.sqrt(left) : Infinity;
    };
    return targets.some(target => {
        const dx = target.position.getX() - cueBall.position.getX();
        const dy = target.position.getY() - cueBall.position.getY();
        const middle = Math.atan2(dy, dx);
        const half = Math.asin(Math.min(1, (target.radius + cueBall.radius) / Math.hypot(dx, dy)));
        return Array.from({ length: 2 * DIRECTIONS + 1 }, (_, index) => middle + half * (index - DIRECTIONS) / (DIRECTIONS + 0.5)).some(angle => {
            const [x, y] = [Math.cos(angle), Math.sin(angle)];
            const distance = way(target, x, y);
            return distance < Infinity && others.every(other => way(other, x, y) > distance);
        });
    });
}

/**
 * Whether the object ball cannot be hit full on both its edges in a straight line from the cue ball, because the
 * hiding ball is in the way of at least one edge.
 */
export function isPartiallyHiddenBehind(objectBall: Ball, cueBall: Ball, hidingBall: Ball): boolean {
    const cx = cueBall.getPosition().getX();
    const cy = cueBall.getPosition().getY();
    const cr = cueBall.getBallRadius();
    const or = objectBall.getBallRadius();
    const bx = hidingBall.getPosition().getX();
    const by = hidingBall.getPosition().getY();
    const br = hidingBall.getBallRadius();

    // S: the crossing of the internal tangents of the cue ball and the hiding ball
    const sx = cx + (bx - cx) * cr / (cr + br);
    const sy = cy + (by - cy) * cr / (cr + br);

    const sbx = bx - sx;
    const sby = by - sy;
    const sox = objectBall.getPosition().getX() - sx;
    const soy = objectBall.getPosition().getY() - sy;

    // alpha: the angle between the line SB and the tangent of the hiding ball through S
    const alpha = Math.asin(br / Math.sqrt(sbx * sbx + sby * sby));
    const sbAngle = angleOf(sbx, sby);
    const sAngleRange: [number, number] = [sbAngle - alpha, sbAngle + alpha];

    // beta: the angle between the line SO and the tangent of the object ball through S
    const beta = Math.asin(or / Math.sqrt(sox * sox + soy * soy));
    const soAngle = angleOf(sox, soy);
    const mAngleRange: [number, number] = [soAngle - beta, soAngle + beta];

    const between = (range1: [number, number], range2: [number, number]) => (range1[0] >= range2[0] && range1[0] <= range2[1]) || (range1[1] >= range2[0] && range1[1] <= range2[1]);
    const add = (range: [number, number], angle: number): [number, number] => [range[0] + angle, range[1] + angle];
    return between(mAngleRange, sAngleRange)
        || between(add(mAngleRange, Math.PI * 2), sAngleRange)
        || between(add(mAngleRange, -Math.PI * 2), sAngleRange);
}
