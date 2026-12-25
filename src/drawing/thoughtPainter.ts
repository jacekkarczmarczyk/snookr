import { cutWay, distance, momentAt, wayLength } from './geometry';
import type { Moment, XY } from './geometry';

/**
 * How a shot a player only thinks about is drawn (SNKR-164): faint balls that roll as the shot would; thin lines drawn as
 * the balls go; streaks as wide as the balls; a line to the ball with the directions the balls take from there.
 */
export const THOUGHT_LOOKS = ['ghosts', 'lines', 'streaks', 'direction'] as const;
export type ThoughtLook = typeof THOUGHT_LOOKS[number];

/** The shot (TableRenderer.paintThought): the ways in table units, their times in any unit, the same in all of them */
export interface ThoughtMarks {
    look: ThoughtLook;
    /** Of a ball */
    radius: number;
    /** The cue ball till it hits the ball it has to, and after that */
    cue: Moment[];
    after: Moment[];
    /** The balls in the order they are hit; until: when it hits the next one; aside: the first ball of a carom */
    balls: { way: Moment[]; until: number; aside: boolean; color: string }[];
    /** How far the fastest ball has gone at the time */
    pace: { t: number; way: number }[];
    /** How long the balls are shown rolling (ms) */
    rolls: number;
    /** The length of the table: the way of the cue ball after the contact fades out over it at the latest */
    length: number;
    /** The balls on the table and the ghost ball: the streaks go under them */
    over: XY[];
}

/** Table units to the screen */
export interface ScreenView {
    point(at: XY): XY;
    size(tableSize: number): number;
}

/** ms: the cue stands at the shot before the balls roll */
const START = 350;

/** ms: a thought comes up */
const SOFT = 200;

/** The lines are drawn in this part of the time the balls roll */
const DRAWN = 0.6;

const WHITE = '#f4f8ff';
const YELLOW = '#ffd84a';
const DASH = [6, 7];

/** The radiuses of a ball: the short strokes that tell only where a ball goes; the streak of the cue ball after the contact */
const SHORT = 9;
const TAIL = 20;

/** So much lighter the streak of a dark ball, to be seen on the cloth of its own colour too */
const STREAK_LIGHTER: Record<string, number> = { '#1b4fb8': 0.45, '#55308f': 0.4, '#0b7a3e': 0.35, '#6e3b1c': 0.3, '#151515': 0 };

/** How long the look needs to show the whole shot (ms), 0: it does not move */
export function thoughtTime(look: ThoughtLook, rolls: number): number {
    return look === 'ghosts' || look === 'lines' ? START + rolls + 500 : 0;
}

/** When the whole shot is seen (ms), before it goes out; a look that rolls the balls never shows the whole of it */
export function thoughtDrawn(look: ThoughtLook, rolls: number): number {
    return look === 'ghosts' ? Infinity : look === 'lines' ? Math.max(SOFT, DRAWN * rolls) : SOFT;
}

/** @param shown ms since the cue stands at the shot */
export function paintThought(context: CanvasRenderingContext2D, marks: ThoughtMarks, shown: number, view: ScreenView): void {
    context.save();
    PAINTERS[marks.look](context, marks, shown, view);
    context.restore();
}

const PAINTERS: Record<ThoughtLook, (context: CanvasRenderingContext2D, marks: ThoughtMarks, shown: number, view: ScreenView) => void> = {
    ghosts: paintGhosts,
    lines: paintLines,
    streaks: paintStreaks,
    direction: paintDirection,
};

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

/** Comes up softly after the swing of the cue */
const softly = (shown: number): number => clamp(shown / SOFT);

/** The ways on the screen from the edge of the ball: the cue ball and the balls sent on to the edge of the ball they hit */
function waysOnScreen({ radius, cue, after, balls }: ThoughtMarks, view: ScreenView): { cue: XY[]; balls: XY[][]; after: XY[] } {
    const r = view.size(radius);
    const trim = (way: Moment[], end: number): XY[] => {
        const points = way.map(view.point);
        return cutWay(points, r + 2, wayLength(points) - end);
    };
    const sent = balls.filter(({ aside }) => !aside);
    return {
        cue: trim(cue, r),
        balls: sent.map(({ way, until }, index) => trim(upTo(way, until), index < sent.length - 1 ? r : 0)),
        after: trim(after, 0),
    };
}

/** The way to the time; the end of a step of the physics may follow the hit with the same t */
function upTo(way: Moment[], until: number): Moment[] {
    const end = way.findIndex(({ t }) => t >= until);
    return end < 0 ? way : way.slice(0, end + 1);
}

interface Stroke {
    color: string;
    width: number;
    alpha: number;
    dash?: number[];
    /** px: it fades out over this length */
    fade?: number;
}

function stroke(context: CanvasRenderingContext2D, way: readonly XY[], { color, width, alpha, dash = [], fade }: Stroke): void {
    const all = wayLength(way);
    if (all <= 0) {
        return;
    }
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineJoin = 'round';
    context.setLineDash(dash);
    // a fading line in short pieces, the dashes go on through them
    const step = fade ? Math.max(4, all / 40) : all;
    for (let from = 0; from < all - 0.01; from += step) {
        context.globalAlpha = alpha * (fade ? clamp(1 - (from + step / 2) / fade) : 1);
        context.lineDashOffset = from;
        context.beginPath();
        trace(context, cutWay(way, from, Math.min(all, from + step)));
        context.stroke();
    }
}

function trace(context: CanvasRenderingContext2D, way: readonly XY[]): void {
    way.forEach(({ x, y }, index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
}

/** The cue ball to the ball, and short strokes: where the last ball goes, and fainter where the cue ball does */
function paintDirection(context: CanvasRenderingContext2D, marks: ThoughtMarks, shown: number, view: ScreenView): void {
    const ways = waysOnScreen(marks, view);
    const alpha = softly(shown);
    const short = SHORT * view.size(marks.radius);
    const direction = (way: XY[], look: Stroke): void => stroke(context, cutWay(way, 0, short), { ...look, fade: Math.min(short, wayLength(way)) });
    stroke(context, ways.cue, { color: WHITE, width: 1.2, alpha: 0.4 * alpha, dash: DASH });
    ways.balls.forEach((way, index) => index < ways.balls.length - 1
        ? stroke(context, way, { color: YELLOW, width: 1.6, alpha: 0.6 * alpha })
        : direction(way, { color: YELLOW, width: 2.2, alpha: 0.85 * alpha }));
    direction(ways.after, { color: WHITE, width: 1.2, alpha: 0.28 * alpha, dash: DASH });
}

/** The lines are drawn as the balls go: the cue ball white, the others yellow; they are gone before the cue goes on */
function paintLines(context: CanvasRenderingContext2D, marks: ThoughtMarks, shown: number, view: ScreenView): void {
    const { cue, balls, after } = waysOnScreen(marks, view);
    const ways = [cue, ...balls];
    const all = ways.reduce((sum, way) => sum + wayLength(way), 0);
    const left = softly(shown) * clamp((START + marks.rolls + 100 - shown) / 400);
    let drawn = clamp(shown / (DRAWN * marks.rolls)) * all;
    // the cue ball goes on while the balls it hit go; a hard shot does not fill the table with its line
    const gone = clamp((drawn - wayLength(cue)) / (all - wayLength(cue) || 1));
    const fade = Math.min(wayLength(after), view.size(marks.length));
    stroke(context, cutWay(after, 0, Math.min(fade, gone * wayLength(after))), { color: WHITE, width: 1.2, alpha: 0.6 * left, fade });
    ways.forEach((way, index) => {
        stroke(context, cutWay(way, 0, Math.max(0, drawn)), { color: index ? YELLOW : WHITE, width: index ? 2 : 1.2, alpha: (index ? 0.85 : 0.45) * left });
        drawn -= wayLength(way);
    });
}

/** Faint balls go the ways at an even pace; the cue ball fades after the contact */
function paintGhosts(context: CanvasRenderingContext2D, { cue, after, balls, pace, rolls, length, radius }: ThoughtMarks, shown: number, view: ScreenView): void {
    const part = (shown - START) / rolls;
    if (part <= 0) {
        return;
    }
    const goal = clamp(part) * pace[pace.length - 1].way;
    const next = pace.findIndex(({ way }) => way >= goal);
    const [a, b] = [pace[Math.max(0, next - 1)], pace[Math.max(0, next)]];
    const t = a.t + (b.t - a.t) * (b.way > a.way ? (goal - a.way) / (b.way - a.way) : 1);
    // they stay a moment where they end
    const left = clamp(1 - (shown - START - rolls - 250) / 250);
    const ghost = (way: Moment[], color: string, alpha: number, fill: number): void => {
        const now = momentAt(way, t);
        // not over the ball itself before it goes, and softly out of it
        const seen = left * alpha * clamp(distance(way[0], now) / (2 * radius));
        const { x, y } = view.point(now);
        context.beginPath();
        context.arc(x, y, view.size(radius), 0, 2 * Math.PI);
        context.globalAlpha = seen * fill;
        context.fillStyle = color;
        context.fill();
        context.globalAlpha = seen * 0.65;
        context.lineWidth = 1.2;
        context.strokeStyle = '#ffffff';
        context.stroke();
    };
    const since = (until: number): number => after.length ? wayLength([...after.filter(moment => moment.t < until), momentAt(after, until)]) : 0;
    const contact = after.length ? after[0].t : Infinity;
    const faded = t <= contact ? 0 : since(t) / Math.min(since(pace[pace.length - 1].t) || 1, length);
    ghost([...cue, ...after], '#ffffff', clamp(1 - faded), 0.3);
    balls.filter(({ aside }) => !aside).forEach(({ way, color }) => ghost(way, color, 1, 0.6));
}

let streakCanvas: HTMLCanvasElement | null = null;

/**
 * Streaks as wide as the balls: a faint one of the cue ball to the ball, those of the balls in their colours, fading;
 * after the contact a narrower and still fainter one of the cue ball, to be told from the first when it comes back on it
 */
function paintStreaks(context: CanvasRenderingContext2D, { cue, after, balls, over, radius }: ThoughtMarks, shown: number, view: ScreenView): void {
    const r = view.size(radius);
    const holes = over.map(view.point);
    const streak = (alpha: number, paint: (layer: CanvasRenderingContext2D) => void): void => {
        context.globalAlpha = alpha * softly(shown);
        context.drawImage(streakLayer(context.canvas, r, holes, paint), 0, 0);
    };
    balls.forEach(({ way, color }) => streak(color === '#151515' ? 0.45 : 0.55, layer => paintBand(layer, way.map(view.point), lighter(color), 2 * r, true)));
    streak(0.1, layer => paintBand(layer, cue.map(view.point), WHITE, 2 * r, false));
    if (after.length) {
        streak(0.075, layer => paintTail(layer, cutWay(after.map(view.point), 0, TAIL * r), WHITE, 0.6 * r));
    }
}

/** A streak on a layer of its own, so that it does not get stronger where it crosses itself; not over the balls */
function streakLayer({ width, height }: HTMLCanvasElement, r: number, holes: readonly XY[], paint: (layer: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    streakCanvas ??= document.createElement('canvas');
    // clears it too
    streakCanvas.width = width;
    streakCanvas.height = height;
    const layer = streakCanvas.getContext('2d')!;
    layer.globalCompositeOperation = 'lighter';
    paint(layer);
    layer.globalCompositeOperation = 'destination-out';
    layer.globalAlpha = 1;
    holes.forEach(({ x, y }) => {
        layer.beginPath();
        layer.arc(x, y, r + 0.5, 0, 2 * Math.PI);
        layer.fill();
    });
    return streakCanvas;
}

/** The whole way as wide, fading to its end or not */
function paintBand(layer: CanvasRenderingContext2D, way: readonly XY[], color: string, width: number, fading: boolean): void {
    layer.strokeStyle = color;
    layer.lineWidth = width;
    layer.lineCap = 'round';
    layer.lineJoin = 'round';
    // fading: many streaks from the start, each a little longer, so that there are no seams
    const steps = fading ? 51 : 1;
    layer.globalAlpha = 1 / steps;
    const all = wayLength(way);
    for (let step = 1; step <= steps; step++) {
        layer.beginPath();
        trace(layer, cutWay(way, 0, all * step / steps));
        layer.stroke();
    }
}

/** Fading and narrowing from half the width to nothing at the end of the way */
function paintTail(layer: CanvasRenderingContext2D, way: readonly XY[], color: string, half: number): void {
    const all = wayLength(way);
    const pieces = Math.max(8, Math.ceil(all / 6));
    const spots = Array.from({ length: pieces }, (_, index) => cutWay(way, all * index / pieces, all * (index + 1) / pieces));
    // as the fading band: from the start, each a little longer
    const steps = 24;
    layer.fillStyle = color;
    layer.globalAlpha = 1 / steps;
    for (let step = 1; step <= steps; step++) {
        layer.beginPath();
        spots.slice(0, Math.round(pieces * step / steps)).forEach((spot, index) => {
            const [a, b] = [half * (1 - index / pieces), half * (1 - (index + 1) / pieces)];
            spot.slice(1).forEach((to, each) => {
                const from = spot[each];
                const long = distance(from, to) || 1;
                const side = { x: (from.y - to.y) / long, y: (to.x - from.x) / long };
                // both turn the same way, so that they fill one shape
                layer.moveTo(from.x - side.x * a, from.y - side.y * a);
                layer.lineTo(to.x - side.x * b, to.y - side.y * b);
                layer.lineTo(to.x + side.x * b, to.y + side.y * b);
                layer.lineTo(from.x + side.x * a, from.y + side.y * a);
                layer.closePath();
                layer.moveTo(to.x + b, to.y);
                layer.arc(to.x, to.y, b, 0, 2 * Math.PI);
            });
        });
        layer.fill();
    }
}

function lighter(color: string): string {
    const light = STREAK_LIGHTER[color] ?? 0.1;
    return `rgb(${[1, 3, 5].map(from => Math.round(parseInt(color.slice(from, from + 2), 16) * (1 - light) + 255 * light)).join()})`;
}
