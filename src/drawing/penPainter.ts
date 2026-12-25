import { cutWay, distance, wayLength } from './geometry';
import type { XY } from './geometry';
import { arrowHead, badgePlace, bowMiddle, HAND_CROSS, numberBadge, PEN_YELLOW } from './handDrawing';
import type { ScreenView } from './thoughtPainter';

type Ball = XY & { radius: number };

/** What the commentator draws at one word (table units), in the look of the plan of a player */
export type PenShape =
    /** A ball in a ring and its ways (none: only the ring); the ones of a combination in order, the last to the pocket */
    | { kind: 'ball'; ball: Ball; ways: XY[][]; through: Ball[] }
    /** Exactly here: a cross as wide as a ball */
    | { kind: 'spot'; at: XY; radius: number }
    /** Somewhere here: a loop, half as big as `up` across and `right` along the table, turned by the degrees */
    | { kind: 'area'; at: XY; up: number; right: number; turn: number };

export interface PenMark {
    shape: PenShape;
    /** When the pen starts (ms, the clock of paintPen) */
    since: number;
    /** When it starts to go out; null: it stays */
    gone: number | null;
}

/** ms of the pen: a ring, one way, a cross, a loop; how long a drawing goes out */
const RING = 380;
const WAY = 850;
const CROSS = 420;
const LOOP = 1100;
const FADE = 400;

/** The loop goes past its start, as drawn by hand; so many of its points make it whole for the colour inside */
const LOOP_POINTS = 73;
const LOOP_WHOLE = 67;

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

/** How long the pen draws the shape (ms) */
export function penTime(shape: PenShape): number {
    return shape.kind === 'ball' ? RING + WAY * shape.ways.length : shape.kind === 'spot' ? CROSS : LOOP;
}

/** Something of the drawing changes still: it is to be painted again */
export function penMoves(marks: readonly PenMark[], now: number): boolean {
    return marks.some(({ shape, since, gone }) => now < since + penTime(shape) || gone !== null && now < gone + FADE);
}

/** The marks still seen */
export function penLeft(marks: readonly PenMark[], now: number): PenMark[] {
    return marks.filter(({ gone }) => gone === null || now < gone + FADE);
}

let layerCanvas: HTMLCanvasElement | null = null;

/** The drawing of the commentator, as much of it as the pen has drawn till now (SNKR-158); the first ball strongest */
export function paintPen(context: CanvasRenderingContext2D, marks: readonly PenMark[], now: number, view: ScreenView): void {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = PEN_YELLOW;
    context.shadowColor = 'rgba(255, 200, 40, 0.85)';
    const balls = marks.filter(({ shape }) => shape.kind === 'ball');
    const numbered = balls.filter(({ shape }) => shape.kind === 'ball' && shape.ways.length);
    // the areas under the lines, the first ball over the others
    const order = [...marks.filter(mark => mark.shape.kind !== 'ball'), ...[...balls].reverse()];
    order.forEach(mark => {
        const { shape, since, gone } = mark;
        const shown = now - since;
        const left = gone === null ? 1 : 1 - clamp((now - gone) / FADE);
        if (shown <= 0 || left <= 0) {
            return;
        }
        if (shape.kind === 'spot') {
            context.globalAlpha = left;
            context.shadowBlur = 8;
            context.lineWidth = 3;
            paintCross(context, view.point(shape.at), view.size(shape.radius) * 1.2, shown / CROSS);
        } else if (shape.kind === 'area') {
            paintArea(context, loopOf(shape).map(view.point), shown / LOOP, left);
        } else {
            const number = numbered.indexOf(mark) + 1;
            paintBall(context, shape, shown, left, mark === balls[0], number || null, view);
        }
    });
    context.restore();
}

function trace(context: CanvasRenderingContext2D, way: readonly XY[]): void {
    context.beginPath();
    way.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
}

/** The points of the bent line, to draw a part of it */
function curve(from: XY, middle: XY, to: XY): XY[] {
    const mix = (a: XY, b: XY, part: number): XY => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });
    return Array.from({ length: 25 }, (_, index) => mix(mix(from, middle, index / 24), mix(middle, to, index / 24), index / 24));
}

function paintCross(context: CanvasRenderingContext2D, at: XY, size: number, part: number): void {
    HAND_CROSS.forEach((stroke, index) => {
        const [from, middle, to] = stroke.map(({ x, y }) => ({ x: at.x + x * size, y: at.y + y * size }));
        const way = curve(from, middle, to);
        trace(context, cutWay(way, 0, clamp(part * 2 - index) * wayLength(way)));
        context.stroke();
    });
}

/** A loop as drawn by hand round the area: a little uneven, its end past the start */
function loopOf({ at, up, right, turn }: Extract<PenShape, { kind: 'area' }>): XY[] {
    const by = turn * Math.PI / 180;
    return Array.from({ length: LOOP_POINTS }, (_, index) => {
        const angle = -0.6 + index / (LOOP_POINTS - 1) * (2 * Math.PI + 0.35);
        const far = 1 + 0.035 * Math.sin(2 * angle + 1) + 0.05 * index / (LOOP_POINTS - 1);
        const [x, y] = [up * far * Math.cos(angle), right * far * Math.sin(angle)];
        return { x: at.x + x * Math.cos(by) - y * Math.sin(by), y: at.y + x * Math.sin(by) + y * Math.cos(by) };
    });
}

function paintArea(context: CanvasRenderingContext2D, loop: readonly XY[], part: number, left: number): void {
    context.shadowBlur = 0;
    context.globalAlpha = 0.2 * clamp(part * 2 - 1) * left;
    context.fillStyle = PEN_YELLOW;
    trace(context, loop.slice(0, LOOP_WHOLE));
    context.fill();
    context.shadowBlur = 8;
    context.globalAlpha = left;
    context.lineWidth = 3;
    trace(context, cutWay(loop, 0, clamp(part * 1.4) * wayLength(loop)));
    context.stroke();
}

/** The ring, then the ways one after another, each with its arrow at the end; the number beside it */
function paintBall(target: CanvasRenderingContext2D, { ball, ways, through }: Extract<PenShape, { kind: 'ball' }>, shown: number, left: number, first: boolean, number: number | null, view: ScreenView): void {
    // on a layer of its own: where the lines cross they are not stronger while the drawing goes out
    const context = left < 1 ? layerOf(target) : target;
    context.globalAlpha = left < 1 || first ? 1 : 0.85;
    context.strokeStyle = PEN_YELLOW;
    context.fillStyle = PEN_YELLOW;
    context.shadowBlur = 8;
    const at = view.point(ball);
    const radius = view.size(ball.radius);
    let pen = shown - RING;
    ways.forEach(way => {
        const points = way.map(view.point);
        if (distance(points[0], points[1]) > radius * 1.6) {
            points[0] = cutWay(points, radius * 1.6, Infinity)[0];
        }
        const legs = points.slice(1).map((to, index) => curve(points[index], bowMiddle(points[index], to, points.length > 2), to));
        const line = legs.flat();
        const part = clamp(pen / WAY);
        if (part > 0) {
            context.lineWidth = first ? 4.5 : 3.2;
            trace(context, cutWay(line, 0, part * wayLength(line)));
            context.stroke();
        }
        if (part === 1) {
            arrowHead(context, line[line.length - 6], line[line.length - 1], first ? 14 : 12);
        }
        pen -= WAY;
    });
    context.lineWidth = first ? 3 : 2.4;
    const ring = (center: XY): void => {
        context.beginPath();
        context.arc(center.x, center.y, radius * 1.5, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * clamp(shown / RING));
        context.stroke();
    };
    ring(at);
    context.lineWidth = 2;
    context.setLineDash([5, 5]);
    through.forEach(each => ring(view.point(each)));
    context.setLineDash([]);
    context.shadowBlur = 0;
    if (number !== null) {
        const last = ways[ways.length - 1].map(view.point);
        context.globalAlpha *= clamp(shown * 2 / RING);
        numberBadge(context, badgePlace(at, last, radius * 3.2), String(number), first ? 14 : 12, first ? '900 19px system-ui, sans-serif' : '800 16px system-ui, sans-serif');
    }
    if (context !== target) {
        target.globalAlpha = left * (first ? 1 : 0.85);
        target.shadowBlur = 0;
        target.drawImage(context.canvas, 0, 0);
    }
}

function layerOf({ canvas }: CanvasRenderingContext2D): CanvasRenderingContext2D {
    layerCanvas ??= document.createElement('canvas');
    // clears it too
    layerCanvas.width = canvas.width;
    layerCanvas.height = canvas.height;
    const layer = layerCanvas.getContext('2d')!;
    layer.lineCap = 'round';
    layer.lineJoin = 'round';
    layer.shadowColor = 'rgba(255, 200, 40, 0.85)';
    return layer;
}
