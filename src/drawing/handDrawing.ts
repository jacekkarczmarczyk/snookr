import { angle, distance, normalize } from './geometry';
import type { XY } from './geometry';

/** What the plan of a player and the pen of the commentator are drawn with (screen positions) */
export const PEN_YELLOW = '#ffd23f';

/** The two strokes of a cross drawn by hand, a little bent and uneven: start, middle, end, in halves of its size (screen) */
export const HAND_CROSS: readonly (readonly [XY, XY, XY])[] = [
    [{ x: -1.06, y: -0.94 }, { x: 0.22, y: -0.24 }, { x: 0.94, y: 1.1 }],
    [{ x: 1, y: -1.08 }, { x: 0.2, y: 0.22 }, { x: -1.08, y: 0.9 }],
];

/** The point a leg of a way bends to, a little bow as drawn by hand; less off the cushions, where the angle tells the shot */
export function bowMiddle(from: XY, to: XY, offCushion: boolean): XY {
    const across = normalize({ x: -(to.y - from.y), y: to.x - from.x }, (offCushion ? 0.0125 : 0.05) * distance(from, to));
    return { x: (from.x + to.x) / 2 + across.x, y: (from.y + to.y) / 2 + across.y };
}

export function arrowHead(context: CanvasRenderingContext2D, from: XY, to: XY, size: number): void {
    const direction = angle({ x: to.x - from.x, y: to.y - from.y });
    context.beginPath();
    context.moveTo(to.x, to.y);
    context.lineTo(to.x - size * Math.cos(direction - 0.45), to.y - size * Math.sin(direction - 0.45));
    context.lineTo(to.x - size * Math.cos(direction + 0.45), to.y - size * Math.sin(direction + 0.45));
    context.closePath();
    context.fill();
}

/**
 * Where the number of a ball stands: beside its way, on the upper side, or not where the way comes back off a cushion;
 * straight up without a way.
 */
export function badgePlace(ball: XY, way: readonly XY[] | undefined, away: number): XY {
    let side = { x: 0, y: -away };
    if (way) {
        const [next, back] = way.slice(1);
        side = normalize({ x: -(next.y - ball.y), y: next.x - ball.x }, away);
        if (back ? side.x * (back.x - next.x) + side.y * (back.y - next.y) > 0 : side.y > 0) {
            side = { x: -side.x, y: -side.y };
        }
    }
    return { x: ball.x + side.x, y: ball.y + side.y };
}

/** A number in a circle */
export function numberBadge(context: CanvasRenderingContext2D, at: XY, text: string, radius: number, font: string): void {
    context.beginPath();
    context.arc(at.x, at.y, radius, 0, 2 * Math.PI);
    context.fillStyle = PEN_YELLOW;
    context.fill();
    context.fillStyle = '#1a1a1a';
    context.font = font;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, at.x, at.y + 0.5);
}
