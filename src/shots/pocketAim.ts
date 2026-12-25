import type { XY } from '../api/types';

/** The mouth of a pocket: the rounded tips of its two jaws (the ends of the cushions) and their radius */
export interface PocketMouth {
    from: XY;
    to: XY;
    /** The radius of the rounded tip of a jaw */
    radius: number;
}

/**
 * The point to send the ball at so that it passes the mouth of the pocket clear of both jaws (SNKR-88): the centre
 * of the pocket lies behind the cushion line, so a ball sent at it from an angle (above all into a side pocket)
 * catches the near jaw. Of the points across the mouth the one with the most room to both tips.
 *
 * @param ball the centre of the ball going to the pocket
 * @param radius the radius of the ball
 * @returns the point and the room left to the nearer jaw (below 0: the ball catches the jaw on the way)
 */
export function pocketAim(ball: XY, mouth: PocketMouth, radius: number): XY & { clearance: number } {
    let best: XY & { clearance: number } = { x: (mouth.from.x + mouth.to.x) / 2, y: (mouth.from.y + mouth.to.y) / 2, clearance: -Infinity };
    for (let step = 1; step < 50; step++) {
        const t = step / 50;
        const point = { x: mouth.from.x + (mouth.to.x - mouth.from.x) * t, y: mouth.from.y + (mouth.to.y - mouth.from.y) * t };
        const clearance = Math.min(distanceToRay(ball, point, mouth.from), distanceToRay(ball, point, mouth.to)) - radius - mouth.radius;
        if (clearance > best.clearance) {
            best = { ...point, clearance };
        }
    }
    return best;
}

/** How near the ray from `start` through `through` passes the point (behind the start: the distance to the start) */
function distanceToRay(start: XY, through: XY, point: XY): number {
    const dx = through.x - start.x;
    const dy = through.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    const along = ((point.x - start.x) * dx + (point.y - start.y) * dy) / length;
    if (along <= 0) {
        return Math.hypot(point.x - start.x, point.y - start.y);
    }
    return Math.abs((point.x - start.x) * dy - (point.y - start.y) * dx) / length;
}

/**
 * The mouth of each pocket from the cushions of the table: the two rounded jaw tips nearest to its centre.
 *
 * @param arcs the rounded ends of the cushions
 */
export function pocketMouths(pockets: readonly XY[], arcs: readonly { center: XY; radius: number }[]): (PocketMouth | null)[] {
    return pockets.map(pocket => {
        const [first, second] = [...arcs]
            .sort((a, b) => Math.hypot(a.center.x - pocket.x, a.center.y - pocket.y) - Math.hypot(b.center.x - pocket.x, b.center.y - pocket.y));
        return first && second ? { from: { ...first.center }, to: { ...second.center }, radius: Math.max(first.radius, second.radius) } : null;
    });
}
