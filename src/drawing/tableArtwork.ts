import { boundaryArc, boundarySegment } from './geometry';
import type { Pocket, PoolMarkings, TableGeometry } from './geometry';

/**
 * Procedural tournament table ("R1"): dark lacquered mahogany frame, tournament green cloth lit by a row of six
 * lamps, cushions covered with the same cloth, black leather pocket rims.
 *
 * Drawn in view coordinates (table units): u = table y (to the right), v = table width - table x (down),
 * the same orientation as TableRenderer.getScreenPosition. The frame is outside of the playing area, so the view
 * has a margin of TABLE_ARTWORK_MARGIN units on every side.
 *
 * Only the geometry the balls play on is fixed: the boundary (cushion noses and pocket jaws), the pockets and the
 * baulk line with the D. The cloth and the wood are generated per device pixel (value noise), so there is no
 * upscaled texture.
 */

export const TABLE_ARTWORK_MARGIN = 3;

/**
 * Cloth color (r, g, b) before lighting - also used for the reflection of the cloth on the balls.
 */
export const TABLE_ARTWORK_CLOTH_RGB: [number, number, number] = [30, 118, 60];

type Vec2 = [number, number];
type Rgb = [number, number, number];
type PathBuilder = (context: CanvasRenderingContext2D) => void;

interface View {
    wpx: number;
    hpx: number;
    /** device pixels per table unit */
    s: number;
    u0: number;
    v0: number;
}

const TAU = Math.PI * 2;
const CORNER_RADIUS = 1.0;
const LINE_WIDTH = 0.18;
const LIGHT = { amb: 0.55, k: 0.45, lamps: [1 / 12, 3 / 12, 5 / 12, 7 / 12, 9 / 12, 11 / 12], su: 20, sv: 70, tint: [0.98, 1, 1.03] as Rgb, vig: 0.42 };
const WOOD = { c0: [26, 9, 5] as Rgb, c1: [104, 40, 20] as Rgb, stripeFreq: 0.42, stripeAmp: 0.16, lineFreq: 2.4, lineAmp: 0.30, poreFreq: 16, poreAmp: 0.13, warp: 0.9 };
const NOSE = { dark: 0.46, soft: 0.2, crest: 0.05 };
const BED = { hard: 0.5, soft: 0.2 };
const RAIL = { bevel: 0.7, crest: 0.10, edge: 0.18 };
const REFLECTIONS = { len: 8.5, h: 1.0, blur: 0.2, alpha: 0.24, color: '255,250,240' };
const POCKET_RIM: Rgb = [22, 18, 16];
const FLOOR: Rgb = [5, 5, 6];

/**
 * Topology of the standard 28-point boundary (all game configs): cushions between the jaw points, and for each
 * pocket the jaw points on both sides [point at the nose, point at the back of the jaw].
 */
const BOUNDARY_POINT_COUNT = 28;
const CUSHIONS: { from: number; to: number; side: 'x0' | 'y0' | 'x1' | 'y1' }[] = [
    { from: 1, to: 4, side: 'x0' },
    { from: 5, to: 8, side: 'y0' },
    { from: 9, to: 12, side: 'x1' },
    { from: 15, to: 18, side: 'x1' },
    { from: 19, to: 22, side: 'y1' },
    { from: 23, to: 26, side: 'x0' },
];
const POCKET_JAWS: [[number, number], [number, number]][] = [
    [[12, 13], [15, 14]], [[1, 0], [26, 27]], [[7, 8], [10, 9]], [[3, 4], [6, 5]], [[17, 18], [20, 19]], [[21, 22], [24, 23]],
];

// ===================== Noise =====================

function hash2(ix: number, iy: number, seed: number): number {
    let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h & 0xffff) / 32767.5 - 1;
}

/**
 * Value noise with quintic interpolation, without a period (hash instead of a permutation table).
 */
function valueNoise(x: number, y: number, seed: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    const ab = a + (b - a) * sx;
    return ab + (c + (d - c) * sx - ab) * sy;
}

interface NoiseLayer {
    ix: Int32Array;
    wx: Float32Array;
    iy: Int32Array;
    wy: Float32Array;
    t: Float32Array;
    nx: number;
}

/**
 * The same function as valueNoise(u·fu, v·fv) for the pixel grid of the view, but faster: lattice values are
 * hashed once, quintic weights computed per column and per row, a sample is 4 array reads.
 */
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

function sdRoundRect(u: number, v: number, x0: number, y0: number, x1: number, y1: number, r: number): number {
    const qx = Math.abs(u - (x0 + x1) / 2) - ((x1 - x0) / 2 - r);
    const qy = Math.abs(v - (y0 + y1) / 2) - ((y1 - y0) / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

const rgb = (c: Rgb, k = 1) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;

// ===================== Geometry =====================

interface BoundaryElementView {
    arc: { c: Vec2; r: number; alpha1: number; alpha2: number } | null;
    p1: Vec2;
    p2: Vec2;
}

interface PocketView {
    c: Vec2;
    r: number;
    cut: { c: Vec2; r: number };
    behind: Vec2[];
}

class TableShape {
    readonly W: number;
    readonly L: number;
    readonly boundary: BoundaryElementView[];
    readonly inner: { u0: number; u1: number; v0: number; v1: number };
    readonly cushionClosings: Vec2[][];
    readonly pockets: PocketView[];

    constructor(readonly geometry: TableGeometry) {
        const points = geometry.boundaryPoints;
        if (points.length !== BOUNDARY_POINT_COUNT) {
            throw new Error(`Table artwork needs the standard ${BOUNDARY_POINT_COUNT}-point boundary, got ${points.length}`);
        }
        this.W = geometry.width;
        this.L = geometry.length;
        const n = points.length;

        // For each point: arc (when d > 0) and the segment to the next point
        this.boundary = points.map((point, i) => {
            const prev = points[(i + n - 1) % n];
            const next = points[(i + 1) % n];
            const arc = point.d ? boundaryArc(prev, point, next, point.d) : null;
            const [p1, p2] = boundarySegment(point, next, point.d, next.d);
            return {
                arc: arc && { c: this.toView(arc.center.x, arc.center.y), r: arc.radius, alpha1: arc.alpha1, alpha2: arc.alpha2 },
                p1: this.toView(p1.x, p1.y),
                p2: this.toView(p2.x, p2.y),
            };
        });

        // Line where the cushions meet the frame (back edge of the rubber): where the corner pocket jaws end
        const railX0 = points[4].x;
        const railY0 = points[5].y;
        const railX1 = points[9].x;
        const railY1 = points[19].y;
        this.inner = { u0: railY0, u1: railY1, v0: this.W - railX1, v1: this.W - railX0 };
        this.cushionClosings = CUSHIONS.map(({ from, to, side }) => {
            const a = points[from];
            const b = points[to];
            const closing: Vec2[] = {
                x0: [[railX0, b.y], [railX0, a.y]],
                x1: [[railX1, b.y], [railX1, a.y]],
                y0: [[b.x, railY0], [a.x, railY0]],
                y1: [[b.x, railY1], [a.x, railY1]],
            }[side] as Vec2[];
            return closing.map(([x, y]) => this.toView(x, y));
        });

        const pots = geometry.pockets;
        this.pockets = POCKET_JAWS.map(([[a1, b1], [a2, b2]]) => {
            const view = (index: number) => this.toView(points[index].x, points[index].y);
            const A1 = view(a1);
            const B1 = view(b1);
            const A2 = view(a2);
            const B2 = view(b2);
            const jawsMiddle: Vec2 = [(A1[0] + A2[0]) / 2, (A1[1] + A2[1]) / 2];
            const pot = pots.reduce((nearest, candidate) => {
                const distance = (p: Pocket) => {
                    const [u, v] = this.toView(p.x, p.y);
                    return Math.hypot(u - jawsMiddle[0], v - jawsMiddle[1]);
                };
                return distance(candidate) < distance(nearest) ? candidate : nearest;
            });
            const c = this.toView(pot.x, pot.y);
            const r = pot.radius;
            const middle = Math.abs(pot.y - this.L / 2) < 10;
            const direction = (p: Vec2, q: Vec2): Vec2 => {
                const dx = q[0] - p[0];
                const dy = q[1] - p[1];
                const l = Math.hypot(dx, dy);
                return [dx / l, dy / l];
            };
            // Cut-out in the frame behind the pocket: an arc through the back ends of the jaws (E1, E2) reaching
            // the back of the pocket circle. The rest of the circle is hidden under the cushions and the frame.
            const [E1, E2] = middle ? [A1, A2] : [B1, B2];
            const mid: Vec2 = [(E1[0] + E2[0]) / 2, (E1[1] + E2[1]) / 2];
            // out of the table along the jaws: the centre of the pocket can lie behind their back ends (pool tables)
            const toMid = direction(jawsMiddle, [(B1[0] + B2[0]) / 2, (B1[1] + B2[1]) / 2]);
            const T: Vec2 = [c[0] + toMid[0] * r, c[1] + toMid[1] * r];
            const dT = Math.hypot(T[0] - mid[0], T[1] - mid[1]);
            const h = Math.hypot(E2[0] - E1[0], E2[1] - E1[1]) / 2;
            const k = (dT * dT - h * h) / (2 * dT);
            const cut = { c: [mid[0] + toMid[0] * k, mid[1] + toMid[1] * k] as Vec2, r: dT - k };
            const t = direction(E1, E2);
            const behind: Vec2[] = [
                [E1[0] - 60 * t[0], E1[1] - 60 * t[1]],
                [E2[0] + 60 * t[0], E2[1] + 60 * t[1]],
                [E2[0] + 60 * t[0] + 60 * toMid[0], E2[1] + 60 * t[1] + 60 * toMid[1]],
                [E1[0] - 60 * t[0] + 60 * toMid[0], E1[1] - 60 * t[1] + 60 * toMid[1]],
            ];
            return { c, r, cut, behind };
        });
    }

    toView(x: number, y: number): Vec2 {
        return [y, this.W - x];
    }

    /**
     * Path from point i0 to i1 with the arcs of the corners, a new one or going on from where the path is.
     */
    traceBoundary(context: CanvasRenderingContext2D, i0: number, i1: number, goOn = false): void {
        const n = this.boundary.length;
        const [u, v] = this.boundary[i0].p1;
        if (goOn) {
            context.lineTo(u, v);
        } else {
            context.moveTo(u, v);
        }
        for (let k = i0; k < i1; k++) {
            const element = this.boundary[k % n];
            if (k > i0 && element.arc) {
                const a = element.arc;
                context.arc(a.c[0], a.c[1], a.r, a.alpha2 - Math.PI / 2, a.alpha1 - Math.PI / 2, true);
            }
            context.lineTo(element.p2[0], element.p2[1]);
        }
    }

    readonly pathBoundary: PathBuilder = (context) => {
        this.traceBoundary(context, 0, this.boundary.length);
        context.closePath();
    };

    /** The boundary without the part of the middle pockets in the frame: straight from jaw to jaw */
    readonly pathBed: PathBuilder = (context) => {
        this.traceBoundary(context, 1, 12);
        this.traceBoundary(context, 15, 26, true);
        context.closePath();
    };

    readonly pathCushions: PathBuilder = (context) => {
        CUSHIONS.forEach((cushion, index) => {
            this.traceBoundary(context, cushion.from, cushion.to);
            this.cushionClosings[index].forEach(([u, v]) => context.lineTo(u, v));
            context.closePath();
        });
    };

    readonly pathInnerRect: PathBuilder = (context) => {
        const { u0, u1, v0, v1 } = this.inner;
        context.rect(u0, v0, u1 - u0, v1 - v0);
    };

    pathOuter(inset = 0): PathBuilder {
        const M = TABLE_ARTWORK_MARGIN;
        return context => context.roundRect(-M + inset, -M + inset, this.L + 2 * M - 2 * inset, this.W + 2 * M - 2 * inset, Math.max(0, CORNER_RADIUS - inset));
    }

    get big(): [number, number, number, number] {
        return [-60, -60, this.L + 120, this.W + 120];
    }
}

// ===================== Base layer (per pixel) =====================

/**
 * Cloth with noise, lighting and vignette, and the procedural wood of the frame, in the native resolution of the
 * view (one ImageData pixel = one device pixel).
 */
function generateBase(shape: TableShape, view: View, cloth: Rgb): HTMLCanvasElement {
    const { wpx, hpx, s, u0, v0 } = view;
    const { W, L } = shape;
    const { u0: inU0, u1: inU1, v0: inV0, v1: inV1 } = shape.inner;
    const canvas = document.createElement('canvas');
    canvas.width = wpx;
    canvas.height = hpx;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(wpx, hpx);
    const data = image.data;

    const M = TABLE_ARTWORK_MARGIN;
    const [cr, cg, cb] = cloth;
    const [tr, tg, tb] = LIGHT.tint;
    const [fr, fg, fb] = FLOOR;
    const inv = 1 / s;
    const halfU = L / 2 + M;
    const halfV = W / 2 + M;

    // Light of the lamps is separable: columns × rows
    const lampU = new Float32Array(wpx);
    const lampV = new Float32Array(hpx);
    const lampAt = (u: number) => LIGHT.lamps.reduce((sum, f) => sum + Math.exp(-(((u - f * L) / LIGHT.su) ** 2)), 0);
    for (let px = 0; px < wpx; px++) {
        lampU[px] = lampAt(u0 + (px + 0.5) * inv);
    }
    for (let py = 0; py < hpx; py++) {
        const v = v0 + (py + 0.5) * inv;
        lampV[py] = Math.exp(-(((v - W / 2) / LIGHT.sv) ** 2));
    }
    const norm = 1 / (LIGHT.amb + LIGHT.k * lampAt(L / 2));

    // Finer nap octave only when it has at least ~1.2 px (aliasing otherwise), wood pores not finer than ~1.2 px
    const fineNap = 0.07 * s >= 1.2;
    const poreFreq = Math.min(WOOD.poreFreq, s / 1.2);
    const midU = L / 2;
    const r30 = Math.cos(0.52);
    const s30 = Math.sin(0.52);
    const r70 = Math.cos(1.22);
    const s70 = Math.sin(1.22);

    // Large blotches of the cloth (smallest octave 1.7 units) computed in grid nodes every G device pixels
    const G = Math.max(1, Math.min(8, Math.floor(1.7 * s / 5)));
    const gw = Math.ceil(wpx / G) + 2;
    const gh = Math.ceil(hpx / G) + 2;
    const blot = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
        const v = v0 + gy * G * inv;
        for (let gx = 0; gx < gw; gx++) {
            const u = u0 + gx * G * inv;
            blot[gy * gw + gx] = 0.022 * valueNoise((u * r30 - v * s30) / 11, (u * s30 + v * r30) / 11, 11)
                + 0.014 * valueNoise((u * r70 + v * s70) / 4.3, (v * r70 - u * s70) / 4.3, 12)
                + 0.008 * valueNoise(u / 1.7, v / 1.7, 13);
        }
    }

    // Cloth: nap (streaks along the table) and grain of 1–2 device pixels
    const nap = makeLayer(view, 1 / 10, 1 / 0.26, 21);
    const napFine = fineNap ? makeLayer(view, 1 / 3.2, 1 / 0.07, 22) : null;
    const grain = makeLayer(view, s / 1.45, s / 1.45, 31);
    // Wood: separate layers for the long rails (grain along u) and the short ones (along v)
    const woodLayer = (fa: number, fc: number, seed: number, long: boolean) => long ? makeLayer(view, fa, fc, seed) : makeLayer(view, fc, fa, seed);
    const woodLayers = [true, false].map(long => ({
        warpA: woodLayer(0.035, 0.3, long ? 41 : 42, long),
        warpB: woodLayer(0.09, 0.7, long ? 51 : 52, long),
        warpC: woodLayer(0.16, 0.25, long ? 46 : 47, long),
        ring: woodLayer(0.12, 1.4, long ? 61 : 62, long),
        pore: woodLayer(0.55, poreFreq, long ? 71 : 72, long),
    }));

    let i = 0;
    for (let py = 0; py < hpx; py++) {
        const v = v0 + (py + 0.5) * inv;
        const lv = lampV[py];
        const dvn = Math.abs(v - W / 2) / halfV;
        const dv4 = dvn * dvn * dvn * dvn;
        for (let px = 0; px < wpx; px++, i += 4) {
            const u = u0 + (px + 0.5) * inv;
            const lt = (LIGHT.amb + LIGHT.k * lampU[px] * lv) * norm;
            const dun = Math.abs(u - L / 2) / halfU;
            const dist = Math.sqrt(Math.sqrt(dun * dun * dun * dun + dv4));
            const vig = 1 - LIGHT.vig * smoothstep(0.8, 1.12, dist);
            let r: number;
            let g: number;
            let b: number;

            if (u >= inU0 && u <= inU1 && v >= inV0 && v <= inV1) {
                // Cloth: blotches (interpolated grid), nap, grain and a bit of white noise
                const gxf = (px + 0.5) / G;
                const gyf = (py + 0.5) / G;
                const gx = gxf | 0;
                const gy = gyf | 0;
                const fx = gxf - gx;
                const fy = gyf - gy;
                const gi = gy * gw + gx;
                const b0 = blot[gi] + (blot[gi + 1] - blot[gi]) * fx;
                const b1 = blot[gi + gw] + (blot[gi + gw + 1] - blot[gi + gw]) * fx;
                let n = b0 + (b1 - b0) * fy;
                n += 0.012 * sample(nap, px, py);
                if (napFine) {
                    n += 0.009 * sample(napFine, px, py);
                }
                n += 0.034 * sample(grain, px, py) + 0.014 * hash2(px, py, 32);
                const k = lt * vig * (1 + n);
                r = cr * tr * k;
                g = cg * tg * k;
                b = cb * tb * k;
            } else {
                const sd = sdRoundRect(u, v, -M, -M, L + M, W + M, CORNER_RADIUS);
                const cover = Math.min(1, Math.max(0, 0.5 - sd * s));
                r = fr;
                g = fg;
                b = fb;
                if (cover > 0) {
                    // Wood: grain along the plank, mitred corners (45°), a joint at the middle pocket
                    const du = u < inU0 ? inU0 - u : (u > inU1 ? u - inU1 : 0);
                    const dv = v < inV0 ? inV0 - v : (v > inV1 ? v - inV1 : 0);
                    let across: number;
                    let seed: number;
                    let layers: typeof woodLayers[number];
                    if (dv >= du) {
                        across = v;
                        seed = (v < W / 2 ? 1 : 2) + (u > midU ? 2 : 0);
                        layers = woodLayers[0];
                    } else {
                        across = u;
                        seed = u < L / 2 ? 5 : 6;
                        layers = woodLayers[1];
                    }
                    const warp = sample(layers.warpA, px, py) + 0.5 * sample(layers.warpB, px, py);
                    const a = across + warp * WOOD.warp + 0.45 * sample(layers.warpC, px, py) + seed * 0.37;
                    const stripes = Math.sin(a * WOOD.stripeFreq * TAU + seed);
                    const ring = 0.5 + 0.5 * Math.sin((a * WOOD.lineFreq + 0.35 * sample(layers.ring, px, py)) * TAU);
                    const r2 = ring * ring;
                    const r4 = r2 * r2;
                    const line = r4 * r4;
                    const pore = sample(layers.pore, px, py);
                    let t = 0.52 + WOOD.stripeAmp * stripes - WOOD.lineAmp * line + WOOD.poreAmp * pore + 0.05 * warp;
                    t = Math.min(1, Math.max(0, t));
                    const wl = (0.45 + 0.55 * lt) * vig;
                    const wr = (WOOD.c0[0] + (WOOD.c1[0] - WOOD.c0[0]) * t) * wl * tr;
                    const wg = (WOOD.c0[1] + (WOOD.c1[1] - WOOD.c0[1]) * t) * wl * tg;
                    const wb = (WOOD.c0[2] + (WOOD.c1[2] - WOOD.c0[2]) * t) * wl * tb;
                    r = fr + (wr - fr) * cover;
                    g = fg + (wg - fg) * cover;
                    b = fb + (wb - fb) * cover;
                }
            }
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 255;
        }
    }
    context.putImageData(image, 0, 0);
    return canvas;
}

// ===================== Vector layers =====================

/**
 * Draws only the blurred shadow of a shape (the shape itself is moved far out of the view). shadowBlur/offset are
 * in bitmap pixels and do not depend on the transformation, so they are converted from table units.
 */
function shadowOnly(context: CanvasRenderingContext2D, s: number, blurUnits: number, color: string, draw: PathBuilder): void {
    const SHIFT = 1000;
    context.save();
    context.shadowColor = color;
    context.shadowBlur = Math.max(0.01, blurUnits * s);
    context.shadowOffsetX = SHIFT * s;
    context.shadowOffsetY = 0;
    context.translate(-SHIFT, 0);
    context.fillStyle = '#000';
    context.strokeStyle = '#000';
    draw(context);
    context.restore();
}

function clipTo(context: CanvasRenderingContext2D, ...paths: PathBuilder[]): void {
    context.beginPath();
    paths.forEach(path => path(context));
    context.clip();
}

function clipOutside(context: CanvasRenderingContext2D, shape: TableShape, ...paths: PathBuilder[]): void {
    context.beginPath();
    context.rect(...shape.big);
    paths.forEach(path => path(context));
    context.clip('evenodd');
}

function pathPolygon(points: Vec2[]): PathBuilder {
    return (context) => {
        context.moveTo(points[0][0], points[0][1]);
        points.slice(1).forEach(([u, v]) => context.lineTo(u, v));
        context.closePath();
    };
}

/**
 * Pool (WPA 2.1): the foot, center and head spots, the head string (American tables, faint) or the baulk line
 * (English tables), the sides of the break box when the rules have one.
 */
function drawPoolMarkings(context: CanvasRenderingContext2D, shape: TableShape, layout: PoolMarkings): void {
    const color = 'rgba(238,242,234,0.82)';
    const line = (y: number, alpha: number): void => {
        const [u] = shape.toView(0, y);
        context.strokeStyle = `rgba(238,242,234,${alpha})`;
        context.lineWidth = LINE_WIDTH;
        context.beginPath();
        context.moveTo(u, 0);
        context.lineTo(u, shape.W);
        context.stroke();
    };
    if (layout.baulkY !== null) {
        line(layout.baulkY, 0.82);
    } else {
        line(layout.headStringY, 0.22);
    }
    if (layout.breakBox) {
        context.strokeStyle = 'rgba(238,242,234,0.22)';
        context.lineWidth = LINE_WIDTH;
        [layout.breakBox.x0, layout.breakBox.x1].forEach((x) => {
            context.beginPath();
            context.moveTo(...shape.toView(x, layout.headStringY));
            context.lineTo(...shape.toView(x, layout.y1));
            context.stroke();
        });
    }
    if (layout.breakEnds) {
        // short lines across the head string at the points A and B of heyball
        context.strokeStyle = 'rgba(238,242,234,0.5)';
        context.lineWidth = LINE_WIDTH;
        [layout.breakEnds.x0, layout.breakEnds.x1].forEach((x) => {
            context.beginPath();
            context.moveTo(...shape.toView(x, layout.headStringY - 0.6));
            context.lineTo(...shape.toView(x, layout.headStringY + 0.6));
            context.stroke();
        });
    }
    context.fillStyle = color;
    const spots = layout.baulkY === null ? [layout.footSpot, layout.centerSpot, layout.headSpot] : [layout.footSpot];
    spots.forEach((spot) => {
        const [u, v] = shape.toView(spot.x, spot.y);
        context.beginPath();
        context.arc(u, v, 0.21, 0, TAU);
        context.fill();
    });
}

/**
 * Sights on the wooden rails: every 1/8 of the length and 1/4 of the width (WPA 2.1), mother of pearl.
 */
function drawDiamonds(context: CanvasRenderingContext2D, shape: TableShape, layout: PoolMarkings): void {
    const M = TABLE_ARTWORK_MARGIN;
    const [u0] = shape.toView(0, layout.y0);
    const [u1] = shape.toView(0, layout.y1);
    const [, v0] = shape.toView(layout.x1, 0);
    const [, v1] = shape.toView(layout.x0, 0);
    const railTop = (shape.inner.v0 - M) / 2;
    const railBottom = (shape.inner.v1 + shape.W + M) / 2;
    const railLeft = (shape.inner.u0 - M) / 2;
    const railRight = (shape.inner.u1 + shape.L + M) / 2;
    const sights: Vec2[] = [];
    for (let k = 1; k < 8; k++) {
        if (k !== 4) {
            const u = u0 + (u1 - u0) * k / 8;
            sights.push([u, railTop], [u, railBottom]);
        }
    }
    for (let k = 1; k < 4; k++) {
        const v = v0 + (v1 - v0) * k / 4;
        sights.push([railLeft, v], [railRight, v]);
    }
    const size = 0.42;
    sights.forEach(([u, v]) => {
        const gradient = context.createLinearGradient(u - size, v - size, u + size, v + size);
        gradient.addColorStop(0, 'rgba(250,246,236,0.95)');
        gradient.addColorStop(0.5, 'rgba(214,224,230,0.9)');
        gradient.addColorStop(1, 'rgba(236,222,206,0.95)');
        context.fillStyle = gradient;
        context.beginPath();
        context.moveTo(u, v - size);
        context.lineTo(u + size * 0.62, v);
        context.lineTo(u, v + size);
        context.lineTo(u - size * 0.62, v);
        context.closePath();
        context.fill();
        context.lineWidth = 0.04;
        context.strokeStyle = 'rgba(0,0,0,0.45)';
        context.stroke();
    });
}

function drawMarkings(context: CanvasRenderingContext2D, shape: TableShape): void {
    const color = 'rgba(238,242,234,0.82)';
    const { dCenter, dRadius, spots, pool } = shape.geometry;
    if (pool) {
        drawPoolMarkings(context, shape, pool);
        return;
    }
    const [ku, kv] = shape.toView(dCenter.x, dCenter.y);
    context.strokeStyle = color;
    context.lineWidth = LINE_WIDTH;
    context.beginPath();
    context.moveTo(ku, 0);
    context.lineTo(ku, shape.W);
    context.stroke();
    context.beginPath();
    context.arc(ku, kv, dRadius, -Math.PI / 2, Math.PI / 2, false);
    context.stroke();
    context.fillStyle = color;
    spots.forEach((spot) => {
        const [u, v] = shape.toView(spot.x, spot.y);
        context.beginPath();
        context.arc(u, v, 0.21, 0, TAU);
        context.fill();
    });
}

function drawPockets(context: CanvasRenderingContext2D, shape: TableShape, cloth: Rgb): void {
    shape.pockets.forEach((pocket) => {
        const [cx, cy] = pocket.c;
        const r = pocket.r;
        const rimWidth = 0.4;
        const behindPath = pathPolygon(pocket.behind);
        const [kx, ky] = pocket.cut.c;
        const kr = pocket.cut.r;

        // Rim of the cut-out in the frame (wrapped leather), behind the line of the jaw ends
        context.save();
        clipTo(context, behindPath);
        clipOutside(context, shape, shape.pathCushions);
        const rim = context.createRadialGradient(kx, ky, kr, kx, ky, kr + rimWidth);
        rim.addColorStop(0, rgb(POCKET_RIM, 0.45));
        rim.addColorStop(0.5, rgb(POCKET_RIM, 1.25));
        rim.addColorStop(1, rgb(POCKET_RIM, 0.7));
        context.fillStyle = rim;
        context.beginPath();
        context.arc(kx, ky, kr + rimWidth, 0, TAU);
        context.fill();
        context.lineWidth = 0.05;
        context.strokeStyle = 'rgba(0,0,0,0.6)';
        context.stroke();
        context.restore();

        // The cloth falls into the hole: darker edge on the bed
        context.save();
        clipTo(context, shape.pathBed);
        const lip = context.createRadialGradient(cx, cy, r, cx, cy, r + 0.35);
        lip.addColorStop(0, 'rgba(0,0,0,0.5)');
        lip.addColorStop(1, 'rgba(0,0,0,0)');
        context.fillStyle = lip;
        context.beginPath();
        context.arc(cx, cy, r + 0.35, 0, TAU);
        context.fill();
        context.restore();

        // The hole: the pocket circle on the bed (playing area) + the cut-out in the frame, never on a cushion
        const hole = (path: PathBuilder) => {
            const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, r);
            gradient.addColorStop(0, 'rgb(1,1,1)');
            gradient.addColorStop(0.6, 'rgb(3,3,3)');
            gradient.addColorStop(0.86, 'rgb(8,8,8)');
            gradient.addColorStop(0.96, rgb(cloth, 0.12));
            gradient.addColorStop(1, rgb(cloth, 0.2));
            context.fillStyle = gradient;
            context.beginPath();
            path(context);
            context.fill();
        };
        context.save();
        clipTo(context, shape.pathBed);
        clipOutside(context, shape, behindPath);
        hole(c => c.arc(cx, cy, r, 0, TAU));
        context.restore();
        context.save();
        clipTo(context, behindPath);
        clipOutside(context, shape, shape.pathCushions);
        hole(c => c.arc(kx, ky, kr, 0, TAU));
        context.restore();
    });
}

function drawVectorLayers(context: CanvasRenderingContext2D, shape: TableShape, s: number, cloth: Rgb): void {
    const M = TABLE_ARTWORK_MARGIN;
    const { L, W } = shape;
    const strokeBoundary = (width: number): PathBuilder => (c) => {
        c.beginPath();
        shape.pathBoundary(c);
        c.lineWidth = width;
        c.stroke();
    };

    // 1. lines and spots (under the cushion shadow)
    context.save();
    clipTo(context, shape.pathBed);
    drawMarkings(context, shape);
    context.restore();

    // 2. shadow of the cushions on the bed: narrow under the nose + wide and soft
    context.save();
    clipTo(context, shape.pathBed);
    shadowOnly(context, s, 1.3, `rgba(0,0,0,${BED.soft})`, strokeBoundary(1.6));
    shadowOnly(context, s, 0.22, `rgba(0,0,0,${BED.hard})`, strokeBoundary(0.34));
    context.restore();

    // 3. cushions: the same cloth, darker rubber nose, slightly lighter crest, gap at the frame
    context.save();
    clipTo(context, shape.pathCushions);
    context.fillStyle = 'rgba(0,0,0,0.05)';
    context.fillRect(-M - 1, -M - 1, L + 2 * M + 2, W + 2 * M + 2);
    shadowOnly(context, s, 0.5, `rgba(255,255,255,${NOSE.crest})`, strokeBoundary(1.7));
    shadowOnly(context, s, 0.55, `rgba(0,0,0,${NOSE.soft})`, strokeBoundary(1.0));
    shadowOnly(context, s, 0.14, `rgba(0,0,0,${NOSE.dark})`, strokeBoundary(0.36));
    shadowOnly(context, s, 0.3, 'rgba(0,0,0,0.4)', (c) => {
        c.beginPath();
        shape.pathInnerRect(c);
        c.lineWidth = 0.22;
        c.stroke();
    });
    context.restore();

    // 4. frame: rounded outer edge, bevel at the cushions, reflections of the lamps on the lacquer
    context.save();
    clipOutside(context, shape, shape.pathBed, shape.pathCushions);
    clipTo(context, shape.pathOuter());
    shadowOnly(context, s, RAIL.bevel, 'rgba(0,0,0,0.75)', (c) => {
        c.beginPath();
        c.rect(...shape.big);
        shape.pathOuter()(c);
        c.fill('evenodd');
    });
    shadowOnly(context, s, 0.3, `rgba(255,240,220,${RAIL.crest})`, (c) => {
        c.beginPath();
        shape.pathOuter(0.55)(c);
        c.lineWidth = 0.22;
        c.stroke();
    });
    shadowOnly(context, s, 0.16, `rgba(255,238,215,${RAIL.edge})`, (c) => {
        c.beginPath();
        shape.pathInnerRect(c);
        c.lineWidth = 0.5;
        c.stroke();
    });
    context.strokeStyle = 'rgba(0,0,0,0.75)';
    context.lineWidth = 0.1;
    context.beginPath();
    shape.pathInnerRect(context);
    context.stroke();
    const railTop = (shape.inner.v0 - M) / 2;
    const railBottom = (shape.inner.v1 + W + M) / 2;
    LIGHT.lamps.forEach((f) => {
        const u = f * L;
        [railTop, railBottom].forEach((v) => {
            shadowOnly(context, s, REFLECTIONS.blur, `rgba(${REFLECTIONS.color},${REFLECTIONS.alpha})`, (c) => {
                // brightness of the reflection fades out towards the ends
                const gradient = c.createLinearGradient(u - REFLECTIONS.len / 2, 0, u + REFLECTIONS.len / 2, 0);
                gradient.addColorStop(0, 'rgba(0,0,0,0)');
                gradient.addColorStop(0.3, 'rgba(0,0,0,0.85)');
                gradient.addColorStop(0.5, 'rgba(0,0,0,1)');
                gradient.addColorStop(0.7, 'rgba(0,0,0,0.85)');
                gradient.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = gradient;
                c.beginPath();
                c.roundRect(u - REFLECTIONS.len / 2, v - REFLECTIONS.h / 2, REFLECTIONS.len, REFLECTIONS.h, REFLECTIONS.h / 2);
                c.fill();
            });
        });
    });
    if (shape.geometry.pool) {
        drawDiamonds(context, shape, shape.geometry.pool);
    }
    context.restore();

    // 5. pockets
    drawPockets(context, shape, cloth);
}

/**
 * Renders the table (with the frame around the playing area) into a new canvas of widthPx × heightPx device pixels,
 * `scale` device pixels per table unit. The view starts TABLE_ARTWORK_MARGIN units before the table on both axes.
 *
 * @param cloth the colour of the cloth (SNKR-30), the tournament green when omitted
 */
export function renderTableArtwork(geometry: TableGeometry, widthPx: number, heightPx: number, scale: number, cloth: Rgb = TABLE_ARTWORK_CLOTH_RGB): HTMLCanvasElement {
    const shape = new TableShape(geometry);
    const view: View = { wpx: widthPx, hpx: heightPx, s: scale, u0: -TABLE_ARTWORK_MARGIN, v0: -TABLE_ARTWORK_MARGIN };
    const canvas = generateBase(shape, view, cloth);
    const context = canvas.getContext('2d')!;
    context.setTransform(scale, 0, 0, scale, -view.u0 * scale, -view.v0 * scale);
    drawVectorLayers(context, shape, scale, cloth);
    return canvas;
}
