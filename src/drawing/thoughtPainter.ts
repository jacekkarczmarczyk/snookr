import { cutWay, distance, momentAt, wayLength } from './geometry';
import type { Moment, XY } from './geometry';

/**
 * How a shot a player only thinks about is drawn (SNKR-164): faint balls that roll as the shot would; thin lines drawn as
 * the balls go; streaks as wide as the balls; a line to the ball with the direction it takes.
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

const WHITE = '#f4f8ff';
const YELLOW = '#ffd84a';
const BLUE = '#a9dcff';
const DASH = [6, 7];

/** So much lighter the streak of a dark ball, to be seen on the cloth of its own colour too */
const STREAK_LIGHTER: Record<string, number> = { '#1b4fb8': 0.45, '#55308f': 0.4, '#0b7a3e': 0.35, '#6e3b1c': 0.3, '#151515': 0 };

/** How long the look needs to show the whole shot (ms), 0: it does not move */
export function thoughtTime(look: ThoughtLook, rolls: number): number {
    return look === 'ghosts' || look === 'lines' ? START + rolls + 500 : 0;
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
const softly = (shown: number): number => clamp(shown / 200);

/** The ways on the screen from the edge of the ball: the cue ball and the balls sent on to the edge of the ball they hit */
function waysOnScreen({ radius, cue, after, balls }: ThoughtMarks, view: ScreenView): { cue: XY[]; balls: XY[][]; after: XY[] } {
    const r = view.size(radius);
    const trim = (way: Moment[], end: number): XY[] => {
        const points = way.map(view.point);
        return cutWay(points, r + 2, wayLength(points) - end);
    };
    const sent = balls.filter(({ aside }) => !aside);
    return {
        cue: trim(cue, sent.length ? r : 0),
        balls: sent.map(({ way, until }, index) => trim(way.filter(({ t }) => t <= until), index < sent.length - 1 ? r : 0)),
        after: trim(after, 0),
    };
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

/** The cue ball to the ball, and a short stroke where the last ball goes */
function paintDirection(context: CanvasRenderingContext2D, marks: ThoughtMarks, shown: number, view: ScreenView): void {
    const ways = waysOnScreen(marks, view);
    const alpha = softly(shown);
    const short = 9 * view.size(marks.radius);
    stroke(context, ways.cue, { color: WHITE, width: 1.2, alpha: 0.35 * alpha, dash: DASH });
    ways.balls.forEach((way, index) => index < ways.balls.length - 1
        ? stroke(context, way, { color: BLUE, width: 1.2, alpha: 0.4 * alpha, dash: DASH })
        : stroke(context, cutWay(way, 0, short), { color: BLUE, width: 2.2, alpha: 0.65 * alpha, fade: Math.min(short, wayLength(way)) }));
}

/** The lines are drawn as the balls go: the cue ball white, the others yellow; they are gone before the cue goes on */
function paintLines(context: CanvasRenderingContext2D, marks: ThoughtMarks, shown: number, view: ScreenView): void {
    const { cue, balls, after } = waysOnScreen(marks, view);
    const ways = [cue, ...balls];
    const all = ways.reduce((sum, way) => sum + wayLength(way), 0);
    const left = softly(shown) * clamp((START + marks.rolls + 100 - shown) / 400);
    let drawn = clamp(shown / (0.6 * marks.rolls)) * all;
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

/** Streaks as wide as the balls: a faint one of the cue ball to the ball, those of the balls in their colours, fading */
function paintStreaks(context: CanvasRenderingContext2D, { cue, balls, over, radius }: ThoughtMarks, shown: number, view: ScreenView): void {
    const holes = over.map(view.point);
    const streak = (way: Moment[], color: string, alpha: number, fading: boolean): void => {
        context.globalAlpha = alpha * softly(shown);
        context.drawImage(streakLayer(context.canvas, way.map(view.point), color, fading, view.size(radius), holes), 0, 0);
    };
    balls.forEach(({ way, color }) => streak(way, lighter(color), color === '#151515' ? 0.45 : 0.55, true));
    streak(cue, WHITE, 0.1, false);
}

/** The streak on a layer of its own, so that it does not get stronger where it crosses itself */
function streakLayer({ width, height }: HTMLCanvasElement, way: readonly XY[], color: string, fading: boolean, r: number, holes: readonly XY[]): HTMLCanvasElement {
    streakCanvas ??= document.createElement('canvas');
    // clears it too
    streakCanvas.width = width;
    streakCanvas.height = height;
    const layer = streakCanvas.getContext('2d')!;
    layer.strokeStyle = color;
    layer.lineWidth = 2 * r;
    layer.lineCap = 'round';
    layer.lineJoin = 'round';
    // fading: many streaks from the start, each a little longer, so that there are no seams
    const steps = fading ? 51 : 1;
    layer.globalCompositeOperation = 'lighter';
    layer.globalAlpha = 1 / steps;
    const all = wayLength(way);
    for (let step = 1; step <= steps; step++) {
        layer.beginPath();
        trace(layer, cutWay(way, 0, all * step / steps));
        layer.stroke();
    }
    layer.globalCompositeOperation = 'destination-out';
    layer.globalAlpha = 1;
    holes.forEach(({ x, y }) => {
        layer.beginPath();
        layer.arc(x, y, r + 0.5, 0, 2 * Math.PI);
        layer.fill();
    });
    return streakCanvas;
}

function lighter(color: string): string {
    const light = STREAK_LIGHTER[color] ?? 0.1;
    return `rgb(${[1, 3, 5].map(from => Math.round(parseInt(color.slice(from, from + 2), 16) * (1 - light) + 255 * light)).join()})`;
}
