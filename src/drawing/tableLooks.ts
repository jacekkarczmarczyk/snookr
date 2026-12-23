import type { PoolMarkings, TableGeometry } from './geometry';
import { TABLE_ARTWORK_MARGIN } from './tableArtwork';
import type { TableLook } from './tableAppearance';

/**
 * The modern looks of the table (SNKR-30, from the mock of the pool tables): pro laminate with aluminium caps, light
 * oak with leather, graphite lacquer with chrome, walnut with brass. Drawn as SnookrTableArtwork: view u = table y (to
 * the right), v = table width - table x (down), a margin of TABLE_ARTWORK_MARGIN on every side, the cloth and the
 * rails generated per device pixel. Only the geometry of the game is taken: the boundary, the pockets, the lines and
 * the spots.
 */

const TAU = Math.PI * 2;
const M = TABLE_ARTWORK_MARGIN;

type Vec2 = [number, number];
type Rgb = [number, number, number];
type PathFn = (c: CanvasRenderingContext2D) => void;
/** u, v, d (d > 0: the corner rounded with tangent points d from it) */
type BPoint = [number, number, number];

// ===================== Looks =====================

type FrameKind = 'laminate' | 'wood' | 'gloss';
type CapMaterial = 'aluminium' | 'chrome' | 'brass' | 'leather';
type CapEnd = 'square' | 'round' | 'angled';
type SightKind = 'pearlDiamond' | 'ivoryDot' | 'ringDot' | 'brassDiamond';
type ModernLook = Exclude<TableLook, 'classic'>;

interface WoodSpec {
    c0: Rgb;
    c1: Rgb;
    stripeFreq: number;
    stripeAmp: number;
    lineFreq: number;
    lineAmp: number;
    poreAmp: number;
    rayAmp: number;
    warp: number;
}

interface Variant {
    cloth: Rgb;
    light: 'panel' | 'lamps';
    frame: {
        kind: FrameKind;
        base: Rgb;
        wood?: WoodSpec;
        cornerRadius: number;
        /** width of the rounded outer edge */
        edge: number;
        /** reflection of the lights on the rails */
        gloss: { alpha: number; blur: number; height: number };
    };
    liner: { light: Rgb; dark: Rgb; width: number };
    cap: { material: CapMaterial; end: CapEnd; corner: number; side: number };
    sights: SightKind;
}

const VARIANTS: Record<ModernLook, Omit<Variant, 'cloth'>> = {
    pro: {
        light: 'panel',
        frame: { kind: 'laminate', base: [40, 41, 44], cornerRadius: 0.55, edge: 0.55, gloss: { alpha: 0.07, blur: 0.9, height: 1.6 } },
        liner: { light: [52, 52, 54], dark: [6, 6, 7], width: 0.32 },
        cap: { material: 'aluminium', end: 'square', corner: 1.7, side: 1.5 },
        sights: 'pearlDiamond',
    },
    oak: {
        light: 'lamps',
        frame: {
            kind: 'wood',
            base: [180, 140, 92],
            wood: { c0: [138, 96, 56], c1: [214, 174, 120], stripeFreq: 0.22, stripeAmp: 0.10, lineFreq: 2.1, lineAmp: 0.26, poreAmp: 0.16, rayAmp: 0.10, warp: 0.5 },
            cornerRadius: 1.1,
            edge: 0.95,
            gloss: { alpha: 0.10, blur: 0.7, height: 1.3 },
        },
        liner: { light: [46, 40, 36], dark: [7, 6, 6], width: 0.36 },
        cap: { material: 'leather', end: 'round', corner: 1.9, side: 1.7 },
        sights: 'ivoryDot',
    },
    steel: {
        light: 'panel',
        frame: { kind: 'gloss', base: [27, 29, 33], cornerRadius: 0.35, edge: 0.4, gloss: { alpha: 0.24, blur: 0.14, height: 0.8 } },
        liner: { light: [58, 58, 60], dark: [6, 6, 7], width: 0.3 },
        cap: { material: 'chrome', end: 'angled', corner: 1.9, side: 1.6 },
        sights: 'ringDot',
    },
    walnut: {
        light: 'lamps',
        frame: {
            kind: 'wood',
            base: [70, 44, 28],
            wood: { c0: [30, 17, 10], c1: [102, 64, 38], stripeFreq: 0.36, stripeAmp: 0.16, lineFreq: 2.6, lineAmp: 0.30, poreAmp: 0.12, rayAmp: 0, warp: 1.1 },
            cornerRadius: 0.9,
            edge: 0.8,
            gloss: { alpha: 0.09, blur: 0.4, height: 1.0 },
        },
        liner: { light: [44, 38, 32], dark: [7, 6, 5], width: 0.32 },
        cap: { material: 'brass', end: 'round', corner: 1.6, side: 1.4 },
        sights: 'brassDiamond',
    },
};

// ===================== Noise =====================

function hash2(ix: number, iy: number, seed: number): number {
    let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h & 0xffff) / 32767.5 - 1;
}

interface View {
    wpx: number;
    hpx: number;
    s: number;
    u0: number;
    v0: number;
}

interface NoiseLayer {
    ix: Int32Array;
    wx: Float32Array;
    iy: Int32Array;
    wy: Float32Array;
    t: Float32Array;
    nx: number;
}

/** valueNoise(u·fu, v·fv) on the pixel grid of the view */
function makeLayer(view: View, fu: number, fv: number, seed: number): NoiseLayer {
    const { wpx, hpx, s, u0, v0 } = view;
    const quintic = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const axis = (n: number, origin: number, f: number) => {
        const index = new Int32Array(n);
        const weight = new Float32Array(n);
        const first = Math.floor((origin + 0.5 / s) * f);
        for (let p = 0; p < n; p++) {
            const x = (origin + (p + 0.5) / s) * f;
            const cell = Math.floor(x);
            index[p] = cell - first;
            weight[p] = quintic(x - cell);
        }
        return { index, weight, first, count: index[n - 1] + 2 };
    };
    const cols = axis(wpx, u0, fu);
    const rows = axis(hpx, v0, fv);
    const nx = cols.count;
    const table = new Float32Array(nx * rows.count);
    for (let j = 0; j < rows.count; j++) {
        for (let k = 0; k < nx; k++) {
            table[j * nx + k] = hash2(k + cols.first, j + rows.first, seed);
        }
    }
    const rowIndex = new Int32Array(hpx);
    for (let p = 0; p < hpx; p++) {
        rowIndex[p] = rows.index[p] * nx;
    }
    return { ix: cols.index, wx: cols.weight, iy: rowIndex, wy: rows.weight, t: table, nx };
}

function sample(layer: NoiseLayer, px: number, py: number): number {
    const t = layer.t;
    const i = layer.iy[py] + layer.ix[px];
    const nx = layer.nx;
    const sx = layer.wx[px];
    const ab = t[i] + (t[i + 1] - t[i]) * sx;
    const cd = t[i + nx] + (t[i + nx + 1] - t[i + nx]) * sx;
    return ab + (cd - ab) * layer.wy[py];
}

function smoothstep(a: number, b: number, x: number): number {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}

function clamp01(x: number): number {
    return x < 0 ? 0 : (x > 1 ? 1 : x);
}

function sdRoundRect(u: number, v: number, x0: number, y0: number, x1: number, y1: number, r: number): number {
    const qx = Math.abs(u - (x0 + x1) / 2) - ((x1 - x0) / 2 - r);
    const qy = Math.abs(v - (y0 + y1) / 2) - ((y1 - y0) / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

const rgba = (c: Rgb, a = 1, k = 1) => `rgba(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)},${a})`;

// ===================== Geometry =====================

/** The 28-point boundary: the cushions between the jaw points */
const CUSHIONS: { from: number; to: number }[] = [
    { from: 1, to: 4 }, { from: 5, to: 8 }, { from: 9, to: 12 }, { from: 15, to: 18 }, { from: 19, to: 22 }, { from: 23, to: 26 },
];
/** Points of the boundary at the table edge (bottoms of the side pocket slots) */
const EDGE_POINTS = [0, 13, 14, 27];

interface Pocket {
    c: Vec2;
    r: number;
    side: boolean;
    /** outward direction signs */
    su: number;
    sv: number;
    /**
     * The opening cut in the rail behind the jaws: side pockets the pocket circle itself, corner pockets a half
     * circle on the line between the back ends of the jaws.
     */
    cut: { c: Vec2; r: number };
}

class Shape {
    readonly W: number;
    readonly L: number;
    readonly bed: BPoint[];
    readonly clothBed: BPoint[];
    readonly cushions: BPoint[][];
    readonly inner: { u0: number; u1: number; v0: number; v1: number };
    readonly pockets: Pocket[];

    constructor(readonly geometry: TableGeometry) {
        const W = geometry.width;
        const L = geometry.length;
        this.W = W;
        this.L = L;
        const bp = geometry.boundaryPoints;
        if (bp.length !== 28) {
            throw new Error(`The table look needs the standard 28-point boundary, got ${bp.length}`);
        }
        const points: BPoint[] = bp.map(p => [...this.toView(p.x, p.y), p.d]);
        this.bed = points;
        this.clothBed = points.filter((_, i) => !EDGE_POINTS.includes(i));
        this.cushions = CUSHIONS.map(({ from, to }) => points.slice(from, to + 1).map((p, i, list) => (i === 0 || i === list.length - 1 ? [p[0], p[1], 0] : p)));
        this.inner = { u0: bp[5].y, u1: bp[19].y, v0: W - bp[9].x, v1: W - bp[4].x };
        this.pockets = geometry.pockets.map((pot) => {
            const [u, v] = this.toView(pot.x, pot.y);
            const side = Math.abs(pot.y - L / 2) < 10;
            // corner: the back ends of the jaws, the sharp points nearest the pocket off the edge of the table
            const [e1, e2] = points
                .filter((p, i) => !p[2] && !EDGE_POINTS.includes(i))
                .sort((a, b) => Math.hypot(a[0] - u, a[1] - v) - Math.hypot(b[0] - u, b[1] - v));
            const cut = side
                ? { c: [u, v] as Vec2, r: pot.radius }
                : { c: [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2] as Vec2, r: Math.hypot(e1[0] - e2[0], e1[1] - e2[1]) / 2 };
            return { c: [u, v] as Vec2, r: pot.radius, side, su: side ? 0 : (u < L / 2 ? -1 : 1), sv: v < W / 2 ? -1 : 1, cut };
        });
    }

    toView(x: number, y: number): Vec2 {
        return [y, this.W - x];
    }

    readonly pathBed: PathFn = c => tracePolygon(c, this.bed);
    readonly pathClothBed: PathFn = c => tracePolygon(c, this.clothBed);
    readonly pathCushions: PathFn = c => this.cushions.forEach(points => tracePolygon(c, points));
    readonly pathCloth: PathFn = (c) => {
        this.pathClothBed(c);
        this.pathCushions(c);
    };

    readonly pathInnerRect: PathFn = (c) => {
        const { u0, u1, v0, v1 } = this.inner;
        c.rect(u0, v0, u1 - u0, v1 - v0);
    };

    pathOuter(radius: number, inset = 0): PathFn {
        return c => c.roundRect(-M + inset, -M + inset, this.L + 2 * M - 2 * inset, this.W + 2 * M - 2 * inset, Math.max(0, radius - inset));
    }

    readonly pathBig: PathFn = c => c.rect(-60, -60, this.L + 120, this.W + 120);
}

/** Closed path through [u, v, d] points; d > 0 rounds the corner with tangent points d from it */
function tracePolygon(ctx: CanvasRenderingContext2D, points: BPoint[]): void {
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

// ===================== Canvas helpers =====================

/** Only the blurred shadow of the shape (the shape is drawn far out of the view) */
function shadowOnly(ctx: CanvasRenderingContext2D, s: number, blurUnits: number, color: string, draw: PathFn): void {
    const SHIFT = 1000;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(0.01, blurUnits * s);
    ctx.shadowOffsetX = SHIFT * s;
    ctx.shadowOffsetY = 0;
    ctx.translate(-SHIFT, 0);
    ctx.fillStyle = '#000';
    ctx.strokeStyle = '#000';
    draw(ctx);
    ctx.restore();
}

function clip(ctx: CanvasRenderingContext2D, rule: CanvasFillRule, ...paths: PathFn[]): void {
    ctx.beginPath();
    paths.forEach(path => path(ctx));
    ctx.clip(rule);
}

const strokePath = (path: PathFn, width: number): PathFn => (c) => {
    c.beginPath();
    path(c);
    c.lineWidth = width;
    c.stroke();
};

const fillPath = (path: PathFn, rule: CanvasFillRule = 'nonzero'): PathFn => (c) => {
    c.beginPath();
    path(c);
    c.fill(rule);
};

const circlePath = (c0: Vec2, r: number): PathFn => (c) => {
    c.moveTo(c0[0] + r, c0[1]);
    c.arc(c0[0], c0[1], r, 0, TAU);
};

/** Draws a device-pixel canvas over the current clip */
function blit(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement): void {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(source, 0, 0);
    ctx.restore();
}

// ===================== Light =====================

interface Light {
    lu: Float32Array;
    lv: Float32Array;
    amb: number;
    k: number;
    norm: number;
    vig: number;
}

function makeLight(variant: Variant, shape: Shape, view: View): Light {
    const { L, W } = shape;
    const logistic = (x: number, half: number, soft: number) => 1 / (1 + Math.exp((Math.abs(x) - half) / soft));
    const fu = variant.light === 'panel'
        ? (u: number) => logistic(u - L / 2, 0.47 * L, 0.07 * L)
        : (u: number) => [0.25, 0.5, 0.75].reduce((sum, f) => sum + Math.exp(-(((u - f * L) / (0.17 * L)) ** 2)), 0) / 1.1;
    const fv = variant.light === 'panel'
        ? (v: number) => logistic(v - W / 2, 0.44 * W, 0.12 * W)
        : (v: number) => Math.exp(-(((v - W / 2) / (0.8 * W)) ** 2));
    const lu = new Float32Array(view.wpx);
    const lv = new Float32Array(view.hpx);
    for (let p = 0; p < view.wpx; p++) {
        lu[p] = fu(view.u0 + (p + 0.5) / view.s);
    }
    for (let p = 0; p < view.hpx; p++) {
        lv[p] = fv(view.v0 + (p + 0.5) / view.s);
    }
    const amb = variant.light === 'panel' ? 0.6 : 0.5;
    const k = 1 - amb;
    const norm = 1 / (amb + k * fu(L / 2) * fv(W / 2));
    const vig = variant.light === 'panel' ? 0.22 : 0.34;
    return { lu, lv, amb, k, norm, vig };
}

// ===================== Per-pixel layers =====================

function newImage(view: View): { canvas: HTMLCanvasElement; image: ImageData; ctx: CanvasRenderingContext2D } {
    const canvas = document.createElement('canvas');
    canvas.width = view.wpx;
    canvas.height = view.hpx;
    const ctx = canvas.getContext('2d')!;
    return { canvas, ctx, image: ctx.createImageData(view.wpx, view.hpx) };
}

/**
 * Worsted cloth: very even, grain of 1–2 device pixels, faint large blotches, lit by the panel or the lamps.
 */
function clothLayer(variant: Variant, shape: Shape, view: View, light: Light): HTMLCanvasElement {
    const { wpx, hpx, s, u0, v0 } = view;
    const { canvas, ctx, image } = newImage(view);
    const data = image.data;
    const { L, W } = shape;
    const [cr, cg, cb] = variant.cloth;
    const blotA = makeLayer(view, 1 / 9, 1 / 9, 11);
    const blotB = makeLayer(view, 1 / 3.1, 1 / 3.1, 12);
    const nap = makeLayer(view, 1 / 6, 1 / 0.35, 21);
    const grain = makeLayer(view, s / 1.4, s / 1.4, 31);
    const halfU = L / 2 + M;
    const halfV = W / 2 + M;
    const pu0 = Math.max(0, Math.floor((shape.inner.u0 - 0.5 - u0) * s));
    const pu1 = Math.min(wpx, Math.ceil((shape.inner.u1 + 0.5 - u0) * s));
    const pv0 = Math.max(0, Math.floor((shape.inner.v0 - 0.5 - v0) * s));
    const pv1 = Math.min(hpx, Math.ceil((shape.inner.v1 + 0.5 - v0) * s));
    for (let py = pv0; py < pv1; py++) {
        const v = v0 + (py + 0.5) / s;
        const dv4 = (Math.abs(v - W / 2) / halfV) ** 4;
        for (let px = pu0; px < pu1; px++) {
            const u = u0 + (px + 0.5) / s;
            const i = 4 * (py * wpx + px);
            const lt = (light.amb + light.k * light.lu[px] * light.lv[py]) * light.norm;
            const dun = Math.abs(u - L / 2) / halfU;
            const vig = 1 - light.vig * smoothstep(0.7, 1.1, Math.sqrt(Math.sqrt(dun ** 4 + dv4)));
            const n = 0.016 * sample(blotA, px, py) + 0.01 * sample(blotB, px, py) + 0.008 * sample(nap, px, py)
                + 0.03 * sample(grain, px, py) + 0.012 * hash2(px, py, 32);
            const k = lt * vig * (1 + n);
            // a bit of sheen in the brightest light: the cloth desaturates slightly
            const sheen = Math.max(0, lt - 0.92) * 40;
            data[i] = cr * k + sheen;
            data[i + 1] = cg * k + sheen;
            data[i + 2] = cb * k + sheen;
            data[i + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
}

/**
 * Rails: laminate, wood or gloss lacquer, the rounded outer edge and the lip at the cushions, antialiased against
 * the floor.
 */
function frameLayer(variant: Variant, shape: Shape, view: View, light: Light): HTMLCanvasElement {
    const { wpx, hpx, s, u0, v0 } = view;
    const { canvas, ctx, image } = newImage(view);
    const data = image.data;
    const { L, W } = shape;
    const { u0: iu0, u1: iu1, v0: iv0, v1: iv1 } = shape.inner;
    const frame = variant.frame;
    const [br, bg, bb] = frame.base;
    const R = frame.cornerRadius;
    const halfU = L / 2 + M;
    const halfV = W / 2 + M;
    const floor: Rgb = [9, 9, 10];
    // layers for the long rails (along u) and the short ones (along v)
    const pair = (fa: number, fc: number, seed: number) => [makeLayer(view, fa, fc, seed), makeLayer(view, fc, fa, seed + 1)];
    const fine = Math.min(9, s / 1.15);
    const streak = pair(0.35, fine, 41);
    const mottle = pair(1 / 3, 1 / 1.2, 43);
    const wood = frame.wood;
    const warpA = wood ? pair(0.035, 0.3, 51) : null;
    const warpB = wood ? pair(0.09, 0.7, 53) : null;
    const warpC = wood ? pair(0.16, 0.25, 55) : null;
    const ring = wood ? pair(0.12, 1.4, 57) : null;
    const pore = wood ? pair(0.5, fine, 59) : null;
    const ray = wood && wood.rayAmp ? pair(0.9, 3.2, 61) : null;
    const skipU0 = iu0 + 9;
    const skipU1 = iu1 - 9;
    const skipV0 = iv0 + 9;
    const skipV1 = iv1 - 9;

    for (let py = 0; py < hpx; py++) {
        const v = v0 + (py + 0.5) / s;
        const dv4 = (Math.abs(v - W / 2) / halfV) ** 4;
        for (let px = 0; px < wpx; px++) {
            const u = u0 + (px + 0.5) / s;
            if (u > skipU0 && u < skipU1 && v > skipV0 && v < skipV1) {
                continue;
            }
            const i = 4 * (py * wpx + px);
            const sd = sdRoundRect(u, v, -M, -M, L + M, W + M, R);
            const cover = clamp01(0.5 - sd * s);
            let r = floor[0];
            let g = floor[1];
            let b = floor[2];
            if (cover > 0) {
                const lt = (light.amb + light.k * light.lu[px] * light.lv[py]) * light.norm;
                const dun = Math.abs(u - L / 2) / halfU;
                const vig = 1 - light.vig * smoothstep(0.75, 1.1, Math.sqrt(Math.sqrt(dun ** 4 + dv4)));
                const du = u < iu0 ? iu0 - u : (u > iu1 ? u - iu1 : 0);
                const dv = v < iv0 ? iv0 - v : (v > iv1 ? v - iv1 : 0);
                const long = dv >= du ? 0 : 1;
                let mr = br;
                let mg = bg;
                let mb = bb;
                if (wood && warpA && warpB && warpC && ring && pore) {
                    const across = long === 0 ? v : u;
                    const plank = long === 0 ? (v < W / 2 ? 1 : 2) + (u > L / 2 ? 2 : 0) : (u < L / 2 ? 5 : 6);
                    const warp = sample(warpA[long], px, py) + 0.5 * sample(warpB[long], px, py);
                    const a = across + warp * wood.warp + 0.45 * sample(warpC[long], px, py) + plank * 0.37;
                    const stripes = Math.sin(a * wood.stripeFreq * TAU + plank);
                    const rg = 0.5 + 0.5 * Math.sin((a * wood.lineFreq + 0.35 * sample(ring[long], px, py)) * TAU);
                    const r2 = rg * rg;
                    const line = r2 * r2 * r2 * r2;
                    let t = 0.52 + wood.stripeAmp * stripes - wood.lineAmp * line + wood.poreAmp * sample(pore[long], px, py) + 0.05 * warp;
                    if (ray) {
                        t += wood.rayAmp * smoothstep(0.55, 0.9, sample(ray[long], px, py));
                    }
                    t = clamp01(t);
                    mr = wood.c0[0] + (wood.c1[0] - wood.c0[0]) * t;
                    mg = wood.c0[1] + (wood.c1[1] - wood.c0[1]) * t;
                    mb = wood.c0[2] + (wood.c1[2] - wood.c0[2]) * t;
                } else {
                    const n = frame.kind === 'laminate'
                        ? 0.05 * sample(streak[long], px, py) + 0.025 * sample(mottle[long], px, py) + 0.03 * hash2(px, py, 77)
                        : 0.02 * sample(mottle[long], px, py) + 0.035 * hash2(px, py, 78);
                    mr *= 1 + n;
                    mg *= 1 + n;
                    mb *= 1 + n;
                }
                // profile: rounded outer edge (darker as it turns away, a soft crest) and the lip at the cushions
                const te = clamp01(1 + sd / frame.edge);
                let shade = 1 - 0.62 * te * te * te + 0.16 * Math.exp(-(((te - 0.3) / 0.16) ** 2));
                const din = Math.max(du, dv);
                if (din < 0.4) {
                    const tl = clamp01(1 - din / 0.22);
                    shade *= 1 - 0.45 * tl * tl * tl;
                    shade += 0.09 * Math.exp(-(((din - 0.26) / 0.07) ** 2));
                }
                const wl = (0.5 + 0.5 * lt) * vig * shade;
                r = floor[0] + (mr * wl - floor[0]) * cover;
                g = floor[1] + (mg * wl - floor[1]) * cover;
                b = floor[2] + (mb * wl - floor[2]) * cover;
            }
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
}

/**
 * Material of the corner and side caps (brushed aluminium, mirror chrome, polished brass, pebbled leather), lit;
 * only near the pockets.
 */
function capLayer(variant: Variant, shape: Shape, view: View, light: Light): HTMLCanvasElement {
    const { wpx, hpx, s, u0, v0 } = view;
    const { canvas, ctx, image } = newImage(view);
    const data = image.data;
    const { u0: iu0, u1: iu1, v0: iv0, v1: iv1 } = shape.inner;
    const material = variant.cap.material;
    const fine = Math.min(9, s / 1.1);
    const brushed = makeLayer(view, 0.18, fine, 81);
    const brushedWide = makeLayer(view, 0.5, 2.2, 83);
    const pebble = makeLayer(view, Math.min(8, s / 1.6), Math.min(8, s / 1.6), 85);
    const pebbleWide = makeLayer(view, 2.6, 2.6, 86);
    const reach = 15;
    const near = (u: number, v: number) => shape.pockets.some(p => Math.abs(u - p.c[0]) < reach && Math.abs(v - p.c[1]) < reach);
    for (let py = 0; py < hpx; py++) {
        const v = v0 + (py + 0.5) / s;
        for (let px = 0; px < wpx; px++) {
            const u = u0 + (px + 0.5) / s;
            const du = u < iu0 ? iu0 - u : (u > iu1 ? u - iu1 : 0);
            const dv = v < iv0 ? iv0 - v : (v > iv1 ? v - iv1 : 0);
            if (Math.max(du, dv) === 0 && !(Math.min(u - iu0, iu1 - u) < 6 && Math.min(v - iv0, iv1 - v) < 6)) {
                continue;
            }
            if (!near(u, v)) {
                continue;
            }
            const i = 4 * (py * wpx + px);
            const lt = (light.amb + light.k * light.lu[px] * light.lv[py]) * light.norm;
            // 0 at the outer edge of the frame, 1 at the cushions
            const depth = clamp01(Math.max(du, dv) === 0 ? 1 : 1 - Math.max(du, dv) / (M + 2));
            let r: number;
            let g: number;
            let b: number;
            if (material === 'aluminium') {
                const n = 0.07 * sample(brushed, px, py) + 0.035 * sample(brushedWide, px, py) + 0.015 * hash2(px, py, 87);
                const k = (0.55 + 0.35 * lt) * (0.86 + 0.18 * depth) * (1 + n);
                r = 158 * k;
                g = 162 * k;
                b = 168 * k;
            } else if (material === 'chrome') {
                // mirror: mostly the dark hall, brighter towards the lit table; the bevels catch the light (vector)
                const env = 0.13 + 0.42 * smoothstep(0.15, 1, depth) * lt;
                const k = env * (1 + 0.02 * sample(brushedWide, px, py) + 0.006 * hash2(px, py, 88));
                r = 20 + 220 * k;
                g = 22 + 224 * k;
                b = 26 + 228 * k;
            } else if (material === 'brass') {
                const band = smoothstep(0.4, 0.52, depth) - smoothstep(0.62, 0.78, depth);
                const env = 0.26 + 0.42 * smoothstep(0.1, 1, depth) * lt + 0.3 * band * lt;
                const k = env * (1 + 0.035 * sample(brushed, px, py) + 0.03 * sample(brushedWide, px, py) + 0.01 * hash2(px, py, 89));
                r = 70 + 150 * k;
                g = 46 + 120 * k;
                b = 14 + 52 * k;
            } else {
                const k = (0.7 + 0.3 * lt) * (1 + 0.16 * sample(pebble, px, py) + 0.08 * sample(pebbleWide, px, py) + 0.04 * hash2(px, py, 90));
                r = 25 * k + 6 * lt;
                g = 23 * k + 6 * lt;
                b = 22 * k + 6 * lt;
            }
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 255;
        }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
}

// ===================== Caps =====================

/**
 * The outline of the cap of a pocket (view units); `inset` > 0 gives the line of the stitching.
 */
function capPolygon(variant: Variant, shape: Shape, pocket: Pocket, inset = 0): BPoint[] {
    const { inner, L, W } = shape;
    const end = variant.cap.end;
    const R = variant.frame.cornerRadius;
    const t = variant.liner.width;
    if (pocket.side) {
        // local: p along the rail from the pocket centre, q from the outer edge inwards
        const Vc = pocket.sv < 0 ? -M : W + M;
        const Vi = pocket.sv < 0 ? inner.v0 : inner.v1;
        const Rw = Math.abs(Vi - Vc);
        const H = pocket.cut.r + t + variant.cap.side - inset;
        const toView = (p: number, q: number, d: number): BPoint => [pocket.cut.c[0] + p, Vc - pocket.sv * q, d];
        // the inner edge goes under the cushions (clipped), so no bevel is drawn along them
        const q0 = inset;
        const q1 = Rw + 1.2 - inset;
        if (end === 'angled') {
            return [toView(-H - 0.9, q0, 0.25), toView(H + 0.9, q0, 0.25), toView(H, q1, 0.08), toView(-H, q1, 0.08)];
        }
        if (end === 'round') {
            const k = 0.9;
            const qm = (q0 + Rw - inset) / 2;
            return [toView(-H, q0, 0.8), toView(H, q0, 0.8), toView(H + k, qm, 1.4), toView(H, q1, 0), toView(-H, q1, 0), toView(-H - k, qm, 1.4)];
        }
        return [toView(-H, q0, 0.3), toView(H, q0, 0.3), toView(H, q1, 0.1), toView(-H, q1, 0.1)];
    }
    // corner, local: p along the long rail (u) inwards from the outer corner, q along the short rail (v)
    const Uc = pocket.su < 0 ? -M : L + M;
    const Vc = pocket.sv < 0 ? -M : W + M;
    const Ui = pocket.su < 0 ? inner.u0 : inner.u1;
    const Rw = Math.abs(Ui - Uc);
    const pc = Math.abs(pocket.cut.c[0] - Uc);
    const P = pc + pocket.cut.r + t + variant.cap.corner - inset;
    const toView = (p: number, q: number, d: number): BPoint => [Uc - pocket.su * p, Vc - pocket.sv * q, d];
    const e = inset;
    // the inner edges go under the cushions (clipped), so no bevel is drawn along them
    const w = Rw + 1.2 - inset;
    const inside = Rw + 4;
    let ends: [BPoint[], BPoint[]];
    if (end === 'angled') {
        ends = [
            [toView(P + 1.2, e, 0.3), toView(P - 0.4, w, 0.08)],
            [toView(w, P - 0.4, 0.08), toView(e, P + 1.2, 0.3)],
        ];
    } else if (end === 'round') {
        ends = [
            [toView(P, e, 0.9), toView(P + 1.0, (e + Rw - inset) / 2, 1.5), toView(P, w, 0)],
            [toView(w, P, 0), toView((e + Rw - inset) / 2, P + 1.0, 1.5), toView(e, P, 0.9)],
        ];
    } else {
        ends = [
            [toView(P, e, 0.3), toView(P, w, 0.1)],
            [toView(w, P, 0.1), toView(e, P, 0.3)],
        ];
    }
    return [
        toView(e, e, Math.max(0.01, R - e)),
        ...ends[0],
        toView(inside, w, 0),
        toView(inside, inside, 0),
        toView(w, inside, 0),
        ...ends[1],
    ];
}

function drawCaps(ctx: CanvasRenderingContext2D, variant: Variant, shape: Shape, s: number, capCanvas: HTMLCanvasElement): void {
    const material = variant.cap.material;
    const t = variant.liner.width;
    const frameClip = (c: CanvasRenderingContext2D) => clip(c, 'evenodd', shape.pathBig, shape.pathCloth);
    shape.pockets.forEach((pocket) => {
        const outline = capPolygon(variant, shape, pocket);
        const pathCap: PathFn = c => tracePolygon(c, outline);
        const cut = circlePath(pocket.cut.c, pocket.cut.r + t);
        const edges: PathFn = (c) => {
            pathCap(c);
            cut(c);
        };

        // shadow of the cap on the rail (and into the cut)
        ctx.save();
        frameClip(ctx);
        clip(ctx, 'evenodd', shape.pathBig, pathCap);
        shadowOnly(ctx, s, 0.28, 'rgba(0,0,0,0.55)', fillPath(pathCap));
        ctx.restore();

        ctx.save();
        frameClip(ctx);
        clip(ctx, 'nonzero', pathCap);
        clip(ctx, 'evenodd', shape.pathBig, cut);
        blit(ctx, capCanvas);
        if (material === 'chrome') {
            // a rolled polished bevel: bright crest, dark fold, a second faint crest further in
            shadowOnly(ctx, s, 0.25, 'rgba(210,225,240,0.22)', strokePath(edges, 1.5));
            shadowOnly(ctx, s, 0.12, 'rgba(0,0,0,0.55)', strokePath(edges, 0.85));
            shadowOnly(ctx, s, 0.06, 'rgba(255,255,255,0.9)', strokePath(edges, 0.44));
            shadowOnly(ctx, s, 0.04, 'rgba(0,0,0,0.85)', strokePath(edges, 0.12));
        } else if (material === 'aluminium') {
            shadowOnly(ctx, s, 0.12, 'rgba(255,255,255,0.35)', strokePath(edges, 0.36));
            shadowOnly(ctx, s, 0.06, 'rgba(0,0,0,0.6)', strokePath(edges, 0.12));
        } else if (material === 'brass') {
            shadowOnly(ctx, s, 0.12, 'rgba(255,236,170,0.45)', strokePath(edges, 0.4));
            shadowOnly(ctx, s, 0.06, 'rgba(40,24,4,0.75)', strokePath(edges, 0.13));
        } else {
            // soft leather: the edges roll down, the stitching a bit inside
            shadowOnly(ctx, s, 0.3, 'rgba(255,255,255,0.10)', strokePath(edges, 0.9));
            shadowOnly(ctx, s, 0.12, 'rgba(0,0,0,0.75)', strokePath(edges, 0.26));
            const stitch = capPolygon(variant, shape, pocket, 0.34);
            const stitchPaths: PathFn[] = [c => tracePolygon(c, stitch), circlePath(pocket.cut.c, pocket.cut.r + t + 0.34)];
            stitchPaths.forEach((path) => {
                ctx.save();
                ctx.setLineDash([0.22, 0.13]);
                ctx.lineCap = 'round';
                ctx.beginPath();
                path(ctx);
                ctx.lineWidth = 0.075;
                ctx.strokeStyle = 'rgba(0,0,0,0.6)';
                ctx.translate(0.025, 0.035);
                ctx.stroke();
                ctx.translate(-0.025, -0.035);
                ctx.strokeStyle = 'rgba(92,86,78,0.95)';
                ctx.lineWidth = 0.06;
                ctx.stroke();
                ctx.restore();
            });
        }
        ctx.restore();
    });
}

// ===================== Pockets =====================

function drawPockets(ctx: CanvasRenderingContext2D, variant: Variant, shape: Shape): void {
    const { light, dark, width: t } = variant.liner;
    shape.pockets.forEach((pocket) => {
        const [cu, cv] = pocket.c;
        const r = pocket.r;
        const [ku, kv] = pocket.cut.c;
        const kr = pocket.cut.r;

        // the rubber (or leather) lining of the cut in the rail: a rounded lip
        ctx.save();
        clip(ctx, 'evenodd', shape.pathBig, shape.pathCloth);
        const lip = ctx.createRadialGradient(ku, kv, kr - 0.02, ku, kv, kr + t);
        lip.addColorStop(0, rgba(dark));
        lip.addColorStop(0.35, rgba(light, 1, 0.8));
        lip.addColorStop(0.6, rgba(light));
        lip.addColorStop(1, rgba(dark, 1, 1.4));
        ctx.fillStyle = lip;
        ctx.beginPath();
        ctx.arc(ku, kv, kr + t, 0, TAU);
        ctx.fill();
        ctx.restore();

        // the hole: the pocket circle on the bed, the cut in the rail; never over a cushion
        const fillHole = (hu: number, hv: number, hr: number) => {
            const hole = ctx.createRadialGradient(hu, hv, 0, hu, hv, hr);
            hole.addColorStop(0, 'rgb(0,0,0)');
            hole.addColorStop(0.72, 'rgb(3,3,3)');
            hole.addColorStop(0.9, 'rgb(8,8,9)');
            hole.addColorStop(1, rgba(dark, 1, 1.5));
            ctx.fillStyle = hole;
            ctx.beginPath();
            ctx.arc(hu, hv, hr, 0, TAU);
            ctx.fill();
        };
        // the cut first (its half on the bed lies inside the pocket circle), so the bed part has no seam over it
        ctx.save();
        clip(ctx, 'evenodd', shape.pathBig, shape.pathCushions);
        fillHole(ku, kv, kr);
        ctx.restore();
        ctx.save();
        clip(ctx, 'nonzero', shape.pathClothBed);
        fillHole(cu, cv, r);
        ctx.restore();

        // the cloth turns down over the edge of the slate
        ctx.save();
        clip(ctx, 'nonzero', shape.pathClothBed);
        clip(ctx, 'evenodd', shape.pathBig, circlePath(pocket.c, r));
        const edge = ctx.createRadialGradient(cu, cv, r, cu, cv, r + 0.34);
        edge.addColorStop(0, 'rgba(0,0,0,0.62)');
        edge.addColorStop(0.45, 'rgba(0,0,0,0.2)');
        edge.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = edge;
        ctx.beginPath();
        ctx.arc(cu, cv, r + 0.34, 0, TAU);
        ctx.fill();
        ctx.restore();
    });
}

// ===================== Cushions, markings, rails =====================

function drawCushionsAndBed(ctx: CanvasRenderingContext2D, shape: Shape, s: number): void {
    // shadow under the cushion noses on the bed
    ctx.save();
    clip(ctx, 'nonzero', shape.pathClothBed);
    shadowOnly(ctx, s, 1.1, 'rgba(0,0,0,0.2)', strokePath(shape.pathBed, 1.2));
    shadowOnly(ctx, s, 0.2, 'rgba(0,0,0,0.42)', strokePath(shape.pathBed, 0.3));
    ctx.restore();

    // the cushions: flat top, a light crest, the nose rolling away from the light
    ctx.save();
    clip(ctx, 'nonzero', shape.pathCushions);
    ctx.fillStyle = 'rgba(0,0,0,0.04)';
    ctx.fillRect(-M, -M, shape.L + 2 * M, shape.W + 2 * M);
    shadowOnly(ctx, s, 0.35, 'rgba(255,255,255,0.07)', strokePath(shape.pathBed, 1.5));
    shadowOnly(ctx, s, 0.45, 'rgba(0,0,0,0.16)', strokePath(shape.pathBed, 0.8));
    shadowOnly(ctx, s, 0.12, 'rgba(0,0,0,0.42)', strokePath(shape.pathBed, 0.3));
    // the seam where the cushion cloth goes under the rail
    shadowOnly(ctx, s, 0.18, 'rgba(0,0,0,0.38)', strokePath(shape.pathInnerRect, 0.24));
    ctx.restore();
}

function drawSpot(ctx: CanvasRenderingContext2D, [u, v]: Vec2, radius: number): void {
    const gradient = ctx.createRadialGradient(u - 0.05, v - 0.05, 0, u, v, radius);
    gradient.addColorStop(0, 'rgba(250,250,246,0.95)');
    gradient.addColorStop(0.8, 'rgba(230,232,226,0.9)');
    gradient.addColorStop(1, 'rgba(200,204,198,0.75)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(u, v, radius, 0, TAU);
    ctx.fill();
}

/** Pool: the head string or the baulk line and the spots (WPA 2.1); snooker: the baulk line, the D and the spots */
function drawMarkings(ctx: CanvasRenderingContext2D, shape: Shape): void {
    const { pool, dCenter, dRadius, spots } = shape.geometry;
    ctx.save();
    clip(ctx, 'nonzero', shape.pathClothBed);
    const line = (y: number, alpha: number, width: number) => {
        const [u] = shape.toView(0, y);
        ctx.strokeStyle = `rgba(240,242,236,${alpha})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(u, 0);
        ctx.lineTo(u, shape.W);
        ctx.stroke();
    };
    if (pool) {
        if (pool.baulkY !== null) {
            line(pool.baulkY, 0.78, 0.12);
        } else {
            line(pool.headStringY, 0.14, 0.08);
        }
        if (pool.breakBox) {
            ctx.strokeStyle = 'rgba(240,242,236,0.14)';
            ctx.lineWidth = 0.08;
            [pool.breakBox.x0, pool.breakBox.x1].forEach(x => {
                ctx.beginPath();
                ctx.moveTo(...shape.toView(x, pool.headStringY));
                ctx.lineTo(...shape.toView(x, pool.y1));
                ctx.stroke();
            });
        }
        if (pool.breakEnds) {
            ctx.strokeStyle = 'rgba(240,242,236,0.45)';
            ctx.lineWidth = 0.1;
            [pool.breakEnds.x0, pool.breakEnds.x1].forEach(x => {
                ctx.beginPath();
                ctx.moveTo(...shape.toView(x, pool.headStringY - 0.6));
                ctx.lineTo(...shape.toView(x, pool.headStringY + 0.6));
                ctx.stroke();
            });
        }
        const poolSpots = pool.baulkY === null ? [pool.footSpot, pool.centerSpot, pool.headSpot] : [pool.footSpot];
        poolSpots.forEach(spot => drawSpot(ctx, shape.toView(spot.x, spot.y), 0.24));
    } else {
        line(dCenter.y, 0.78, 0.14);
        const [ku, kv] = shape.toView(dCenter.x, dCenter.y);
        ctx.beginPath();
        ctx.arc(ku, kv, dRadius, -Math.PI / 2, Math.PI / 2, false);
        ctx.stroke();
        spots.forEach(spot => drawSpot(ctx, shape.toView(spot.x, spot.y), 0.21));
    }
    ctx.restore();
}

/** Reflections of the lights on the rails (glossy, satin or matte) */
function drawRailGloss(ctx: CanvasRenderingContext2D, variant: Variant, shape: Shape, s: number): void {
    const { L, W, inner } = shape;
    const { alpha, blur, height: h } = variant.frame.gloss;
    const top = (inner.v0 - M) / 2;
    const bottom = (inner.v1 + W + M) / 2;
    const left = (inner.u0 - M) / 2;
    const right = (inner.u1 + L + M) / 2;
    ctx.save();
    clip(ctx, 'evenodd', shape.pathBig, shape.pathCloth);
    clip(ctx, 'nonzero', shape.pathOuter(variant.frame.cornerRadius, variant.frame.edge * 0.5));
    const band = (u0: number, u1: number, v0: number, v1: number, a: number, vertical: boolean) => {
        shadowOnly(ctx, s, blur, `rgba(255,252,246,${a})`, (c) => {
            const gradient = vertical ? c.createLinearGradient(0, v0, 0, v1) : c.createLinearGradient(u0, 0, u1, 0);
            gradient.addColorStop(0, 'rgba(0,0,0,0)');
            gradient.addColorStop(0.18, 'rgba(0,0,0,0.9)');
            gradient.addColorStop(0.5, 'rgba(0,0,0,1)');
            gradient.addColorStop(0.82, 'rgba(0,0,0,0.9)');
            gradient.addColorStop(1, 'rgba(0,0,0,0)');
            c.fillStyle = gradient;
            c.beginPath();
            c.roundRect(u0, v0, u1 - u0, v1 - v0, Math.min(u1 - u0, v1 - v0) / 2);
            c.fill();
        });
    };
    if (variant.light === 'panel') {
        [top, bottom].forEach((v) => {
            band(0.12 * L, 0.47 * L, v - h / 2, v + h / 2, alpha, false);
            band(0.53 * L, 0.88 * L, v - h / 2, v + h / 2, alpha, false);
        });
        [left, right].forEach(u => band(u - h / 2, u + h / 2, 0.2 * W, 0.8 * W, alpha * 0.55, true));
    } else {
        [top, bottom].forEach(v => [0.25, 0.5, 0.75].forEach(f => band(f * L - 0.06 * L, f * L + 0.06 * L, v - h / 2, v + h / 2, alpha, false)));
    }
    ctx.restore();
}

/** Sights every 1/8 of the length and 1/4 of the width, 3 11/16" from the cushion nose (WPA 2.1); pool only */
function drawSights(ctx: CanvasRenderingContext2D, variant: Variant, shape: Shape, layout: PoolMarkings): void {
    const offset = 3.6875 * 25.4 / 26.25;
    const [u0] = shape.toView(0, layout.y0);
    const [u1] = shape.toView(0, layout.y1);
    const [, v0] = shape.toView(layout.x1, 0);
    const [, v1] = shape.toView(layout.x0, 0);
    const sights: [number, number, boolean][] = [];
    for (let k = 1; k < 8; k++) {
        if (k !== 4) {
            const u = u0 + (u1 - u0) * k / 8;
            sights.push([u, v0 - offset, true], [u, v1 + offset, true]);
        }
    }
    for (let k = 1; k < 4; k++) {
        const v = v0 + (v1 - v0) * k / 4;
        sights.push([u0 - offset, v, false], [u1 + offset, v, false]);
    }
    const diamond = (u: number, v: number, along: boolean, a: number, b: number) => {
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
    };
    const pearl = (u: number, v: number, size: number) => {
        const gradient = ctx.createLinearGradient(u - size, v - size, u + size, v + size);
        gradient.addColorStop(0, '#f7f3ea');
        gradient.addColorStop(0.35, '#dfe6ec');
        gradient.addColorStop(0.6, '#f1e9f2');
        gradient.addColorStop(1, '#e6dccb');
        return gradient;
    };
    sights.forEach(([u, v, along]) => {
        ctx.save();
        if (variant.sights === 'pearlDiamond') {
            diamond(u, v, along, 0.55, 0.24);
            ctx.fillStyle = pearl(u, v, 0.55);
            ctx.fill();
            ctx.lineWidth = 0.035;
            ctx.strokeStyle = 'rgba(0,0,0,0.55)';
            ctx.stroke();
        } else if (variant.sights === 'brassDiamond') {
            diamond(u, v, along, 0.58, 0.3);
            const brass = ctx.createLinearGradient(u - 0.5, v - 0.5, u + 0.5, v + 0.5);
            brass.addColorStop(0, '#f2d58a');
            brass.addColorStop(0.5, '#a97a2c');
            brass.addColorStop(1, '#e0bb68');
            ctx.fillStyle = brass;
            ctx.fill();
            ctx.lineWidth = 0.035;
            ctx.strokeStyle = 'rgba(30,16,4,0.7)';
            ctx.stroke();
            diamond(u, v, along, 0.42, 0.18);
            ctx.fillStyle = pearl(u, v, 0.42);
            ctx.fill();
        } else if (variant.sights === 'ivoryDot') {
            ctx.beginPath();
            ctx.arc(u, v, 0.23, 0, TAU);
            const ivory = ctx.createRadialGradient(u - 0.07, v - 0.08, 0, u, v, 0.23);
            ivory.addColorStop(0, '#fbf5e4');
            ivory.addColorStop(0.75, '#eadfc4');
            ivory.addColorStop(1, '#cdbf9e');
            ctx.fillStyle = ivory;
            ctx.fill();
            ctx.lineWidth = 0.035;
            ctx.strokeStyle = 'rgba(60,40,20,0.55)';
            ctx.stroke();
        } else {
            ctx.beginPath();
            ctx.arc(u, v, 0.3, 0, TAU);
            const ring = ctx.createLinearGradient(u - 0.3, v - 0.3, u + 0.3, v + 0.3);
            ring.addColorStop(0, '#f4f6f8');
            ring.addColorStop(0.5, '#6d7278');
            ring.addColorStop(1, '#d6dade');
            ctx.fillStyle = ring;
            ctx.fill();
            ctx.lineWidth = 0.03;
            ctx.strokeStyle = 'rgba(0,0,0,0.7)';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(u, v, 0.2, 0, TAU);
            ctx.fillStyle = '#eef0ee';
            ctx.fill();
        }
        ctx.restore();
    });
}

// ===================== Table =====================

/**
 * Renders the table in a modern look into a new canvas of widthPx × heightPx device pixels, `scale` device pixels per
 * table unit (as renderTableArtwork).
 */
export function renderTableLook(look: ModernLook, cloth: Rgb, geometry: TableGeometry, widthPx: number, heightPx: number, scale: number): HTMLCanvasElement {
    const variant: Variant = { ...VARIANTS[look], cloth };
    const shape = new Shape(geometry);
    const s = scale;
    const view: View = { wpx: widthPx, hpx: heightPx, s, u0: -M, v0: -M };
    const light = makeLight(variant, shape, view);
    const canvas = document.createElement('canvas');
    canvas.width = view.wpx;
    canvas.height = view.hpx;
    const ctx = canvas.getContext('2d')!;
    const frame = frameLayer(variant, shape, view, light);
    const clothCanvas = clothLayer(variant, shape, view, light);
    const caps = capLayer(variant, shape, view, light);

    ctx.drawImage(frame, 0, 0);
    ctx.setTransform(s, 0, 0, s, M * s, M * s);

    ctx.save();
    clip(ctx, 'nonzero', shape.pathCloth);
    blit(ctx, clothCanvas);
    ctx.restore();

    drawMarkings(ctx, shape);
    drawCushionsAndBed(ctx, shape, s);
    drawRailGloss(ctx, variant, shape, s);
    if (geometry.pool) {
        ctx.save();
        clip(ctx, 'evenodd', shape.pathBig, shape.pathCloth);
        drawSights(ctx, variant, shape, geometry.pool);
        ctx.restore();
    }
    drawPockets(ctx, variant, shape);
    drawCaps(ctx, variant, shape, s, caps);
    return canvas;
}
