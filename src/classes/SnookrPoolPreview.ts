/**
 * Preview of the pool games on the welcome screen (the games themselves are not implemented yet).
 *
 * WPA 9 ft table in inches, axes as in the snooker games: x across the table (0..50), y along it (0..100); on the
 * canvas u = y (to the right) and v = width - x (down), like SnookrRenderer.getScreenPosition. Playing area 100 × 50
 * between the cushion noses, ball 2.25". The foot cushion is y = 0 (left, the rack), the head cushion y = 100 (right,
 * the kitchen), like the baulk in snooker. Corner mouth 4.5" (jaws 4.5/√2 from the corner of the noses, facings at
 * 142°), side mouth 5" (facings at 103.5°). Cushions 2" deep, wooden rail 5.5".
 */

const TAU = Math.PI * 2;
const INK = 'rgba(255, 255, 255, 0.6)';
const GOLD = '#f2c94c';
const WHITE = '#f2eee3';

/**
 * Colors of the balls 0 (cue ball) to 8; balls 9-15 are stripes of the colors 1-7.
 */
const BALL_COLORS = [WHITE, '#f2c00f', '#1b4fb8', '#c4122f', '#55308f', '#e8661c', '#0b7a3e', '#7c1a26', '#151515'];

const WIDTH = 50;
const LENGTH = 100;
const BALL_RADIUS = 2.25 / 2;
const CUSHION = 2;
const MARGIN = CUSHION + 5.5;
const RAIL: [number, number, number, number] = [-CUSHION, -CUSHION, WIDTH + CUSHION, LENGTH + CUSHION];
const FOOT_SPOT: [number, number] = [WIDTH / 2, LENGTH / 4];
const HEAD_SPOT: [number, number] = [WIDTH / 2, LENGTH * 3 / 4];
const CUE_BALL: PoolBall = [0, 31, 82];

/**
 * [number, x, y]; number 0 is the cue ball.
 */
type PoolBall = [number, number, number];

/**
 * [x, y, d]: d > 0 rounds the corner with tangent points d from it (as SnookrTableBoundary.createLineArc).
 */
type BoundaryPoint = [number, number, number];

interface PoolTable {
    balls: PoolBall[];
    /** Pockets of the players in one pocket: [x, y, color] */
    marks?: [number, number, string][];
    /** No early ten: an early 10 goes back to the table */
    early?: boolean;
    /** Bank pool: path of the cue ball off a cushion */
    bank?: boolean;
}

const BOUNDARY: BoundaryPoint[] = (() => {
    const deg = Math.PI / 180;
    const a = 4.5 / Math.SQRT2;
    const ca = a - CUSHION * Math.tan(52 * deg);
    const sm = 5 / 2;
    const sa = sm + CUSHION * Math.tan(13.5 * deg);
    const h = LENGTH / 2;
    const j = 0.3;
    const w = WIDTH;
    const l = LENGTH;
    const c = CUSHION;
    return [
        // corner throats go round the corner of the rail line, so no piece of cushion is left behind the hole
        [0, a, j], [0, h - sm, j], [-c, h - sa, 0], [-c, h + sa, 0], [0, h + sm, j], [0, l - a, j], [-c, l - ca, 0], [-c, l + c, 0], [ca, l + c, 0],
        [a, l, j], [w - a, l, j], [w - ca, l + c, 0], [w + c, l + c, 0], [w + c, l - ca, 0],
        [w, l - a, j], [w, h + sm, j], [w + c, h + sa, 0], [w + c, h - sa, 0], [w, h - sm, j], [w, a, j], [w + c, ca, 0], [w + c, -c, 0], [w - ca, -c, 0],
        [w - a, 0, j], [a, 0, j], [ca, -c, 0], [-c, -c, 0], [-c, ca, 0],
    ];
})();

/**
 * Drop holes [x, y, radius] behind the mouths; the visible part is cut by the cushions (and the frame cut-out behind
 * them). The centre of a corner hole is 0.9" behind both noses, so its edge stays behind the mouth line.
 */
const POCKETS: [number, number, number][] = [
    [-0.9, -0.9, 3], [WIDTH + 0.9, -0.9, 3], [-0.9, LENGTH + 0.9, 3], [WIDTH + 0.9, LENGTH + 0.9, 3],
    [-2.6, LENGTH / 2, 2.6], [WIDTH + 2.6, LENGTH / 2, 2.6],
];

/**
 * Tight rack: the apex ball on the foot spot, rows towards the foot cushion, neighbouring balls touching (rows √3·R
 * apart, balls in a row 2R apart). The apex centre is at y = 100/4 = ¼ of the length from the foot cushion.
 */
function tightRack(rows: number[][]): PoolBall[] {
    return rows.flatMap((row, k) => row.map((ball, i): PoolBall => [
        ball,
        FOOT_SPOT[0] + (i - (row.length - 1) / 2) * 2 * BALL_RADIUS,
        FOOT_SPOT[1] - k * Math.sqrt(3) * BALL_RADIUS,
    ]));
}

function poolTable(rows: number[][], extra: Omit<PoolTable, 'balls'> = {}): PoolTable {
    return { balls: [CUE_BALL, ...tightRack(rows)], ...extra };
}

const TEN_BALL_RACK = [[1], [2, 3], [4, 10, 5], [6, 7, 8, 9]];

export const POOL_TABLES: Record<string, PoolTable> = {
    '8ball': poolTable([[1], [9, 2], [10, 8, 3], [11, 4, 12, 5], [6, 13, 7, 14, 15]]),
    '9ball': poolTable([[1], [2, 3], [4, 9, 5], [6, 7], [8]]),
    '10ball': poolTable(TEN_BALL_RACK),
    '10ball-ne': poolTable(TEN_BALL_RACK, { early: true }),
    // the two foot corner pockets (next to the rack) belong to the players
    'onepocket': poolTable([[3], [12, 6], [9, 1, 14], [5, 11, 2, 15], [10, 7, 13, 4, 8]], { marks: [[WIDTH + 0.9, -0.9, GOLD], [-0.9, -0.9, '#7fb6ff']] }),
    'bank': poolTable([[7], [2, 11], [14, 5, 9], [3, 12, 6, 15], [10, 1, 13, 8, 4]], { bank: true }),
    'straight': poolTable([[7], [2, 11], [14, 9, 6], [3, 12, 8, 15], [5, 10, 13, 4, 1]]),
};

function linearGradient(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): CanvasGradient {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
    return gradient;
}

function softCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, stops: [number, string][]): void {
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
}

function paintShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    softCircle(ctx, cx + 0.2 * r, cy + 0.3 * r, 1.4 * r, [[0, 'rgba(0, 0, 0, 0.35)'], [0.7, 'rgba(0, 0, 0, 0.15)'], [1, 'rgba(0, 0, 0, 0)']]);
    softCircle(ctx, cx + 0.05 * r, cy + 0.1 * r, 1.05 * r, [[0, 'rgba(0, 0, 0, 0.7)'], [0.85, 'rgba(0, 0, 0, 0.45)'], [1, 'rgba(0, 0, 0, 0)']]);
}

/**
 * TV style shading of the balls (as SnookrRenderer.shadeBall), filling the whole offscreen square.
 */
function shadeBall(c: CanvasRenderingContext2D, x: number, y: number, r: number, size: number): void {
    const shade = c.createRadialGradient(x - 0.25 * r, y - 0.35 * r, 0, x - 0.05 * r, y - 0.05 * r, 1.12 * r);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
    shade.addColorStop(0.3, 'rgba(255, 255, 255, 0.05)');
    shade.addColorStop(0.55, 'rgba(0, 0, 0, 0.05)');
    shade.addColorStop(0.85, 'rgba(0, 0, 0, 0.38)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.78)');
    c.fillStyle = shade;
    c.fillRect(0, 0, size, size);

    const bounce = c.createRadialGradient(x + 0.3 * r, y + 0.62 * r, 0, x + 0.3 * r, y + 0.62 * r, 0.75 * r);
    bounce.addColorStop(0, 'rgba(34, 139, 34, 0.45)');
    bounce.addColorStop(1, 'rgba(34, 139, 34, 0)');
    c.fillStyle = bounce;
    c.fillRect(0, 0, size, size);

    c.save();
    c.translate(x - 0.15 * r, y - 0.5 * r);
    c.rotate(-0.15);
    c.scale(1, 0.38);
    const highlight = c.createRadialGradient(0, 0, 0, 0, 0, 0.42 * r);
    highlight.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    highlight.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
    highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = highlight;
    c.beginPath();
    c.arc(0, 0, 0.42 * r, 0, TAU);
    c.fill();
    c.restore();

    c.beginPath();
    c.arc(x - 0.3 * r, y - 0.5 * r, Math.max(0.6, 0.07 * r), 0, TAU);
    c.fillStyle = 'rgba(255, 255, 255, 0.95)';
    c.fill();
}

/**
 * Paints the ball into an offscreen square (everything filled edge to edge) and cuts it with a single circle, so the
 * rim has exactly one antialiased edge (no light fringe), then copies it 1:1 to integer device pixels.
 */
function paintBall(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, ball: number): void {
    const pad = 3;
    const ix = Math.floor(cx - r) - pad;
    const iy = Math.floor(cy - r) - pad;
    const size = Math.ceil(2 * r) + 2 * pad + 2;
    const offscreen = document.createElement('canvas');
    offscreen.width = size;
    offscreen.height = size;
    const c = offscreen.getContext('2d');
    if (!c) {
        return;
    }
    const x = cx - ix;
    const y = cy - iy;
    c.fillStyle = ball > 8 ? WHITE : BALL_COLORS[ball];
    c.fillRect(0, 0, size, size);
    if (ball > 8) {
        c.fillStyle = BALL_COLORS[ball - 8];
        c.fillRect(0, y - 0.58 * r, size, 1.16 * r);
    }
    if (ball > 0 && r >= 5) {
        c.beginPath();
        c.arc(x, y, 0.54 * r, 0, TAU);
        c.fillStyle = '#f7f4ea';
        c.fill();
        c.fillStyle = '#111';
        c.font = `800 ${(ball > 9 ? 0.6 : 0.74) * r}px "Segoe UI", Arial, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(ball), x, y + 0.05 * r);
    }
    shadeBall(c, x, y, r, size);
    c.globalCompositeOperation = 'destination-in';
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fillStyle = '#000';
    c.fill();
    ctx.drawImage(offscreen, ix, iy);
}

function dashed(ctx: CanvasRenderingContext2D, points: [number, number][], diameter: number, dpr: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([0.24 * diameter, 0.17 * diameter]);
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineWidth = Math.max(1.5 * dpr, 0.07 * diameter);
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
}

/**
 * Closed path through [u, v, d] points; d > 0 rounds the corner with tangent points d from it.
 */
function tracePolygon(ctx: CanvasRenderingContext2D, points: BoundaryPoint[]): void {
    const n = points.length;
    const [u0, v0, d0] = points[0];
    const [u1, v1] = points[1];
    const l0 = Math.hypot(u1 - u0, v1 - v0);
    ctx.moveTo(u0 + (u1 - u0) * d0 / l0, v0 + (v1 - v0) * d0 / l0);
    for (let k = 1; k <= n; k++) {
        const [u, v, d] = points[k % n];
        const [nu, nv] = points[(k + 1) % n];
        if (!d) {
            ctx.lineTo(u, v);
            continue;
        }
        const [pu, pv] = points[k - 1];
        let angle = Math.abs(Math.atan2(pv - v, pu - u) - Math.atan2(nv - v, nu - u));
        if (angle > Math.PI) {
            angle = TAU - angle;
        }
        ctx.arcTo(u, v, nu, nv, d * Math.tan(angle / 2));
    }
    ctx.closePath();
}

/**
 * Draws the pool table of the game (POOL_TABLES key) centered in the canvas, sized to cssWidth × cssHeight
 * at the device pixel ratio.
 */
export function drawPoolPreview(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number, gameId: string): void {
    const table = POOL_TABLES[gameId];
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(cssWidth * dpr));
    const h = Math.max(1, Math.round(cssHeight * dpr));
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = `${w / dpr}px`;
    canvas.style.height = `${h / dpr}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx || !table) {
        return;
    }
    ctx.clearRect(0, 0, w, h);

    const W = WIDTH;
    const L = LENGTH;
    const M = MARGIN;
    const s = Math.min(w / (L + 2 * M), h / (W + 2 * M));
    const ox = (w - (L + 2 * M) * s) / 2 + M * s;
    const oy = (h - (W + 2 * M) * s) / 2 + M * s;
    const V = (x: number, y: number): [number, number] => [y, W - x];
    const P = (x: number, y: number): [number, number] => [ox + y * s, oy + (W - x) * s];
    const px = 1 / s;

    const bed: BoundaryPoint[] = BOUNDARY.map(([x, y, d]) => [...V(x, y), d]);
    const [rx0, ry0, rx1, ry1] = RAIL;
    const rail: [number, number, number, number] = [ry0, W - rx1, ry1 - ry0, rx1 - rx0];
    type PathFn = (c: CanvasRenderingContext2D) => void;
    const outerPath: PathFn = c => c.roundRect(-M, -M, L + 2 * M, W + 2 * M, 2);
    const bigPath: PathFn = c => c.rect(-M - 10, -M - 10, L + 2 * M + 20, W + 2 * M + 20);
    const bedPath: PathFn = c => tracePolygon(c, bed);
    const railPath: PathFn = c => c.rect(...rail);
    const clip = (rule: CanvasFillRule, ...paths: PathFn[]): void => {
        ctx.beginPath();
        paths.forEach(path => path(ctx));
        ctx.clip(rule);
    };
    const circle = (u: number, v: number, r: number): void => {
        ctx.beginPath();
        ctx.arc(u, v, r, 0, TAU);
    };

    ctx.save();
    ctx.setTransform(s, 0, 0, s, ox, oy);
    clip('nonzero', outerPath);

    // frame: lacquered mahogany, darker towards the cushions, a soft highlight along the outer edge
    ctx.fillStyle = linearGradient(ctx, 0, -M, 0, W + M, [[0, '#3a150a'], [0.12, '#56200f'], [0.5, '#46190c'], [0.88, '#56200f'], [1, '#2c0f07']]);
    ctx.fillRect(-M, -M, L + 2 * M, W + 2 * M);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-M + 0.5, -M + 0.5, L + 2 * M - 1, W + 2 * M - 1, 0.6);
    ctx.lineWidth = Math.max(0.25, px);
    ctx.strokeStyle = 'rgba(255, 228, 200, 0.10)';
    ctx.stroke();
    ctx.restore();

    // cushions (the same cloth, a bit darker) and the bed, only inside the rail line: where the throat of a pocket
    // reaches into the frame, the hole (or wood) shows
    ctx.fillStyle = '#176230';
    ctx.fillRect(...rail);
    const cloth = ctx.createRadialGradient(L / 2, W * 0.42, 0, L / 2, W * 0.42, Math.hypot(L, W) * 0.58);
    cloth.addColorStop(0, '#278a4d');
    cloth.addColorStop(0.55, '#1e763c');
    cloth.addColorStop(1, '#13532a');
    ctx.save();
    clip('nonzero', railPath);
    ctx.beginPath();
    bedPath(ctx);
    ctx.fillStyle = cloth;
    ctx.fill();
    ctx.restore();

    // markings (foot and head spot, head string as a row of small dots) and the shadow of the cushions on the bed
    ctx.save();
    clip('nonzero', bedPath);
    ctx.fillStyle = 'rgba(238, 242, 234, 0.82)';
    const spotRadius = Math.max(0.32, 1.2 * px);
    [FOOT_SPOT, HEAD_SPOT].forEach(([x, y]) => {
        circle(...V(x, y), spotRadius);
        ctx.fill();
    });
    const [headU] = V(0, HEAD_SPOT[1]);
    ctx.fillStyle = 'rgba(238, 242, 234, 0.5)';
    for (let v = 1.25; v < W; v += 1.25) {
        if (Math.abs(v - W / 2) > 0.6) {
            circle(headU, v, Math.max(0.1, 0.7 * px));
            ctx.fill();
        }
    }
    ctx.beginPath();
    bedPath(ctx);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.stroke();
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.stroke();
    ctx.restore();

    // cushion noses: darker rubber edge, lighter crest
    ctx.save();
    clip('nonzero', railPath);
    clip('evenodd', bigPath, bedPath);
    ctx.beginPath();
    bedPath(ctx);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.stroke();
    ctx.lineWidth = 0.45;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    railPath(ctx);
    ctx.lineWidth = Math.max(0.12, px);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.stroke();

    // pockets: the hole is visible on the bed (and in the throat) and in the cut-out of the frame, never on a cushion
    const marks = table.marks ?? [];
    POCKETS.forEach(([x, y, r]) => {
        const [u, v] = V(x, y);
        const mark = marks.find(([mx, my]) => mx === x && my === y);
        const hole = (): void => {
            const gradient = ctx.createRadialGradient(u, v, 0, u, v, r);
            gradient.addColorStop(0, 'rgb(1, 1, 1)');
            gradient.addColorStop(0.6, 'rgb(3, 3, 3)');
            gradient.addColorStop(0.86, 'rgb(8, 8, 8)');
            gradient.addColorStop(0.96, 'rgb(4, 14, 7)');
            gradient.addColorStop(1, 'rgb(6, 24, 12)');
            circle(u, v, r);
            ctx.fillStyle = gradient;
            ctx.fill();
            if (mark) {
                const lineWidth = Math.max(0.5, 2.5 * px);
                circle(u, v, r - lineWidth / 2);
                ctx.lineWidth = lineWidth;
                ctx.strokeStyle = mark[2];
                ctx.stroke();
            }
        };
        ctx.save();
        clip('nonzero', bedPath);
        hole();
        ctx.restore();
        ctx.save();
        clip('evenodd', outerPath, railPath);
        hole();
        clip('evenodd', bigPath, bedPath);
        circle(u, v, r + 0.2);
        ctx.lineWidth = 0.4;
        ctx.strokeStyle = 'rgba(20, 14, 11, 0.9)';
        ctx.stroke();
        ctx.restore();
    });

    // diamonds on the rail: every 1/8 of the length and 1/4 of the width, 3 11/16" from the cushion nose
    const diamondOffset = 3.6875;
    const diamond = (u: number, v: number, along: boolean): void => {
        const a = 0.55;
        const b = 0.26;
        ctx.beginPath();
        if (along) {
            ctx.moveTo(u - a, v);
            ctx.lineTo(u, v - b);
            ctx.lineTo(u + a, v);
            ctx.lineTo(u, v + b);
        } else {
            ctx.moveTo(u, v - a);
            ctx.lineTo(u + b, v);
            ctx.lineTo(u, v + a);
            ctx.lineTo(u - b, v);
        }
        ctx.closePath();
        ctx.fillStyle = '#eee4cc';
        ctx.fill();
    };
    for (let k = 1; k < 8; k++) {
        if (k !== 4) {
            diamond(k * L / 8, -diamondOffset, true);
            diamond(k * L / 8, W + diamondOffset, true);
        }
    }
    for (let k = 1; k < 4; k++) {
        diamond(-diamondOffset, k * W / 4, false);
        diamond(L + diamondOffset, k * W / 4, false);
    }
    ctx.restore();

    // device pixels from here: indicators, then the balls (drawn 1:1, see paintBall)
    const r = BALL_RADIUS * s;
    const D = 2 * r;
    const lineWidth = Math.max(1.5 * dpr, 0.08 * D);

    if (table.bank) {
        // cue ball -> nearer long cushion -> ghost ball touching the apex ball (all in table units)
        const [, cx, cy] = table.balls[0];
        const [ax, ay] = FOOT_SPOT;
        const bx = cx > W / 2 ? W - BALL_RADIUS : BALL_RADIUS;
        const by = cy + (ay - cy) * (bx - cx) / (2 * bx - ax - cx);
        const length = Math.hypot(ax - bx, ay - by);
        const gx = ax - (ax - bx) / length * 2 * BALL_RADIUS;
        const gy = ay - (ay - by) / length * 2 * BALL_RADIUS;
        const [gu, gv] = P(gx, gy);
        dashed(ctx, [P(cx, cy), P(bx, by), [gu, gv]], D, dpr);
        ctx.beginPath();
        ctx.arc(gu, gv, r - Math.max(dpr, 0.04 * D), 0, TAU);
        ctx.lineWidth = Math.max(1.2 * dpr, 0.05 * D);
        ctx.strokeStyle = INK;
        ctx.stroke();
    }

    const ten = table.balls.find(ball => ball[0] === 10);
    if (table.early && ten) {
        // an early 10 goes back to the table: its ghost in the foot pocket next to the rack, a gold arrow to the rack
        const [ex, ey] = P(WIDTH + 1.8, -1.8);
        const [tx, ty] = P(ten[1] + 2 * BALL_RADIUS + BALL_RADIUS + 0.7, ten[2]);
        ctx.save();
        circle(ex, ey, r - lineWidth / 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.fill();
        ctx.setLineDash([0.16 * D, 0.11 * D]);
        ctx.lineWidth = lineWidth;
        ctx.strokeStyle = GOLD;
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = GOLD;
        ctx.font = `800 ${0.46 * D}px "Segoe UI", Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('10', ex, ey + 0.03 * D);
        // curve bulging away from the rack
        const dx = tx - ex;
        const dy = ty - ey;
        const length = Math.hypot(dx, dy);
        const qx = (ex + tx) / 2 + dy / length * length * 0.15;
        const qy = (ey + ty) / 2 - dx / length * length * 0.15;
        const startLength = Math.hypot(qx - ex, qy - ey);
        const endLength = Math.hypot(tx - qx, ty - qy);
        const sx = ex + (qx - ex) / startLength * r * 1.4;
        const sy = ey + (qy - ey) / startLength * r * 1.4;
        const ux = (tx - qx) / endLength;
        const uy = (ty - qy) / endLength;
        const head = 0.5 * D;
        const hx = tx - ux * head * 0.8;
        const hy = ty - uy * head * 0.8;
        const curve = (): void => {
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.quadraticCurveTo(qx, qy, hx, hy);
        };
        ctx.save();
        ctx.lineCap = 'round';
        curve();
        ctx.lineWidth = lineWidth * 2.6;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.stroke();
        curve();
        ctx.lineWidth = lineWidth;
        ctx.strokeStyle = GOLD;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx - uy * head * 0.55, hy + ux * head * 0.55);
        ctx.lineTo(hx + uy * head * 0.55, hy - ux * head * 0.55);
        ctx.closePath();
        ctx.lineJoin = 'round';
        ctx.lineWidth = lineWidth * 0.9;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.stroke();
        ctx.fillStyle = GOLD;
        ctx.fill();
        ctx.restore();
    }

    const positions = table.balls.map(([, x, y]) => P(x, y));
    positions.forEach(([x, y]) => paintShadow(ctx, x, y, r));
    positions.forEach(([x, y], i) => paintBall(ctx, x, y, r, table.balls[i][0]));
}
