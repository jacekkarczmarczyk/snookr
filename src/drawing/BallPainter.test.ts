import { describe, expect, it } from 'vitest';
import { ENGLISH_RED, ENGLISH_YELLOW, paintSurface, POOL_BALL_COLORS, POOL_WHITE, poolBallLook } from './BallPainter';
import type { SurfaceLook } from './BallPainter';
import { axisAngle } from './orientation';
import type { Mat3 } from './orientation';

describe('poolBallLook', () => {
    it('numbered: solids 1-8, stripes 9-15 in the colours of 1-7, a plain cue ball', () => {
        expect(poolBallLook(0)).toEqual({ base: POOL_WHITE, stripe: null, number: null });
        expect(poolBallLook(3)).toEqual({ base: POOL_BALL_COLORS[3], stripe: null, number: 3 });
        expect(poolBallLook(8)).toEqual({ base: POOL_BALL_COLORS[8], stripe: null, number: 8 });
        expect(poolBallLook(11)).toEqual({ base: POOL_WHITE, stripe: POOL_BALL_COLORS[3], number: 11 });
    });

    it('red and yellow: 1-7 red, 9-15 yellow without numbers but with a print, the numbered black 8', () => {
        expect(poolBallLook(2, 'redYellow')).toEqual({ base: ENGLISH_RED, stripe: null, number: null, print: true });
        expect(poolBallLook(14, 'redYellow')).toEqual({ base: ENGLISH_YELLOW, stripe: null, number: null, print: true });
        expect(poolBallLook(8, 'redYellow')).toEqual(poolBallLook(8));
        expect(poolBallLook(0, 'redYellow')).toEqual({ base: POOL_WHITE, stripe: null, number: null, print: false });
    });
});

// ---- the painting of the surface before SNKR-116 (a [r, g, b] for every point): the pixels must stay the same ----

type Rgb = [number, number, number];
const STRIPE_HALF_WIDTH = 0.58;
const DISC_COS = Math.cos(0.57);
const DISC_TAN = Math.tan(0.57);
const DISC_RGB: Rgb = [247, 244, 234];
const DIGIT_RGB: Rgb = [17, 17, 17];
const PRINT_RING = Math.tan(0.12);
const PRINT_HALF_LINE = 0.02;
const PRINT_LINE_HALF_LENGTH = 0.12 * 0.55;
const PRINT_COS = Math.cos(0.16);
const PRINT_ALPHA = 0.32;
const MASK_SIZE = 64;
const SUPERSAMPLING = 3;

function mix(a: Rgb, b: Rgb, t: number): Rgb {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function sampleMask(mask: Float32Array, u: number, v: number): number {
    const x = u - 0.5;
    const y = v - 0.5;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const at = (ix: number, iy: number): number => ix < 0 || iy < 0 || ix >= MASK_SIZE || iy >= MASK_SIZE ? 0 : mask[iy * MASK_SIZE + ix];
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

function sample(bx: number, by: number, bz: number, { base, stripe, mask, print }: SurfaceLook): Rgb {
    const ax = Math.abs(bx);
    if (mask && ax > DISC_COS) {
        const u = (bx > 0 ? by : -by) / ax / DISC_TAN;
        const v = bz / ax / DISC_TAN;
        return mix(DISC_RGB, DIGIT_RGB, sampleMask(mask, (u * 0.5 + 0.5) * MASK_SIZE, (v * 0.5 + 0.5) * MASK_SIZE));
    }
    if (stripe && Math.abs(bz) < STRIPE_HALF_WIDTH) {
        return stripe;
    }
    if (print && bx > PRINT_COS) {
        const u = by / bx;
        const v = bz / bx;
        const onRing = Math.abs(Math.hypot(u, v) - PRINT_RING) < PRINT_HALF_LINE;
        const onLine = Math.abs(v) < PRINT_HALF_LINE && Math.abs(u) < PRINT_LINE_HALF_LENGTH;
        if (onRing || onLine) {
            return mix(base, print, PRINT_ALPHA);
        }
    }
    return base;
}

function referenceSurface(size: number, x: number, y: number, r: number, m: Mat3, look: SurfaceLook): Uint8ClampedArray {
    const data = new Uint8ClampedArray(4 * size * size);
    const step = 1 / SUPERSAMPLING;
    for (let py = 0; py < size; py++) {
        for (let px = 0; px < size; px++) {
            let red = 0;
            let green = 0;
            let blue = 0;
            for (let sy = 0; sy < SUPERSAMPLING; sy++) {
                for (let sx = 0; sx < SUPERSAMPLING; sx++) {
                    let dx = (px + (sx + 0.5) * step - x) / r;
                    let dy = (py + (sy + 0.5) * step - y) / r;
                    const d2 = dx * dx + dy * dy;
                    if (d2 > 0.998) {
                        const scale = Math.sqrt(0.998 / d2);
                        dx *= scale;
                        dy *= scale;
                    }
                    const dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
                    const [sr, sg, sb] = sample(m[0] * dx + m[3] * dy + m[6] * dz, m[1] * dx + m[4] * dy + m[7] * dz, m[2] * dx + m[5] * dy + m[8] * dz, look);
                    red += sr;
                    green += sg;
                    blue += sb;
                }
            }
            const index = 4 * (py * size + px);
            data[index] = red / 9;
            data[index + 1] = green / 9;
            data[index + 2] = blue / 9;
            data[index + 3] = 255;
        }
    }
    return data;
}

function seeded(seed: number): () => number {
    let state = seed;
    return () => {
        state = (state * 1664525 + 1013904223) % 4294967296;
        return state / 4294967296;
    };
}

describe('paintSurface (SNKR-116)', () => {
    it('paints the same pixels as before, for every kind of ball, size and orientation', () => {
        const random = seeded(116);
        // a mask with soft edges, as a rendered digit: ink in a block, partial on its border
        const mask = new Float32Array(MASK_SIZE * MASK_SIZE).map((_, i) => {
            const [mx, my] = [i % MASK_SIZE, Math.floor(i / MASK_SIZE)];
            return mx > 20 && mx < 44 && my > 12 && my < 52 ? (mx === 21 || my === 13 ? random() : 1) : 0;
        });
        const red: Rgb = [196, 18, 47];
        const white: Rgb = [242, 238, 227];
        const looks: SurfaceLook[] = [
            { base: red, stripe: null, mask, print: null },
            { base: white, stripe: red, mask, print: null },
            { base: red, stripe: null, mask: null, print: [255, 255, 255] },
            { base: [242, 192, 15], stripe: null, mask: null, print: [120, 20, 20] },
            { base: white, stripe: null, mask: null, print: null },
        ];
        let compared = 0;
        for (const r of [4.3, 9.5, 17.8, 29]) {
            for (const look of looks) {
                for (let n = 0; n < 6; n++) {
                    const axis = [random() - 0.5, random() - 0.5, random() - 0.5];
                    const length = Math.hypot(...axis);
                    const m = axisAngle(axis[0] / length, axis[1] / length, axis[2] / length, random() * 2 * Math.PI);
                    const size = Math.ceil(2 * r) + 6;
                    const [x, y] = [r + 2 + random(), r + 2 + random()];
                    const data = new Uint8ClampedArray(4 * size * size).fill(7);
                    paintSurface(data, size, x, y, r, m, look);

                    expect(data).toEqual(referenceSurface(size, x, y, r, m, look));
                    compared += size * size;
                }
            }
        }
        expect(compared).toBeGreaterThan(50000);
    });
});
