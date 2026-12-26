import { roll } from './orientation';
import type { Mat3 } from './orientation';

const TAU = 2 * Math.PI;

/** The cue ball and the white part of the stripes */
export const POOL_WHITE = '#f2eee3';

/** Colours of the pool balls 0 (cue ball) to 8; 9-15 are the stripes of 1-7 */
export const POOL_BALL_COLORS = [POOL_WHITE, '#f2c00f', '#1b4fb8', '#c4122f', '#55308f', '#e8661c', '#0b7a3e', '#7c1a26', '#151515'];

/** English pool: 1-7 red, 9-15 yellow, the 8 black */
export const ENGLISH_RED = '#c4122f';
export const ENGLISH_YELLOW = '#f2c00f';

/** How the pool balls look: numbered (solids and stripes) or red and yellow (English pool) */
export type PoolBallSkin = 'numbered' | 'redYellow';

/**
 * How a ball looks: the base colour, a stripe around the equator, a number in two white discs on the equator, or
 * a small faint print (like on the snooker balls), so that rolling is visible on plain balls.
 */
export interface BallLook {
    base: string;
    stripe: string | null;
    number: number | null;
    print?: boolean;
}

export function poolBallLook(ballNumber: number, skin: PoolBallSkin = 'numbered'): BallLook {
    if (skin === 'redYellow' && ballNumber !== 8) {
        const base = ballNumber === 0 ? POOL_WHITE : ballNumber < 8 ? ENGLISH_RED : ENGLISH_YELLOW;
        return { base, stripe: null, number: null, print: ballNumber !== 0 };
    }
    if (ballNumber > 8) {
        return { base: POOL_WHITE, stripe: POOL_BALL_COLORS[ballNumber - 8], number: ballNumber };
    }
    return { base: POOL_BALL_COLORS[ballNumber], stripe: null, number: ballNumber || null };
}

/** The stripe covers the ball between these heights along its axis (ball units) */
const STRIPE_HALF_WIDTH = 0.58;
/** Angular radius of the white number disc */
const DISC_ANGLE = 0.57;
const DISC_COS = Math.cos(DISC_ANGLE);
const DISC_TAN = Math.tan(DISC_ANGLE);
const DISC_RGB: Rgb = [247, 244, 234];
const DIGIT_RGB: Rgb = [17, 17, 17];
/** The faint print (as TableRenderer.drawBallLogo): a ring with a line inside, around +x */
const PRINT_RING = Math.tan(0.12);
const PRINT_HALF_LINE = 0.02;
const PRINT_LINE_HALF_LENGTH = 0.12 * 0.55;
const PRINT_COS = Math.cos(0.16);
const PRINT_ALPHA = 0.32;
const PRINT_LIGHT_RGB: Rgb = [255, 255, 255];
const PRINT_DARK_RGB: Rgb = [120, 20, 20];
/** Size of the digit masks (texture pixels) */
const MASK_SIZE = 64;
/** Subsamples per pixel side */
const SUPERSAMPLING = 3;

type Rgb = [number, number, number];

/**
 * The orientation showing a number disc to the viewer with the stripe horizontal (for still pictures).
 */
export const FRONT_ORIENTATION: Mat3 = [0, 1, 0, 0, 0, 1, 1, 0, 0];
/** The same turned a little up and to the left: the light of the lamps falls on the print */
const LIT_ORIENTATION = roll(FRONT_ORIENTATION, -0.08, -0.27, 1);

/**
 * Paints pool balls: the surface pixel by pixel from the orientation of the ball (so the stripe and the numbers
 * roll and get flattened towards the edge), into an offscreen square filled edge to edge, shaded, then cut with
 * a single circle so the rim has one antialiased edge (no light fringe), and copied to the canvas.
 */
export class BallPainter {
    private offscreen: HTMLCanvasElement | null = null;
    /** The pixels of the last ball painted, used again for the next one of the same size */
    private image: ImageData | null = null;
    private readonly masks = new Map<number, Float32Array>();
    /** The picture of paintPrinted: there is one */
    private printed: Float32Array | null = null;
    private readonly rgbCache = new Map<string, Rgb>();

    /**
     * @param clothRgb colour of the cloth reflected at the bottom of the balls ('r, g, b')
     */
    constructor(private readonly clothRgb = '34, 139, 34') {
    }

    paint(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, orientation: Mat3, look: BallLook): void {
        const base = this.rgb(look.base);
        this.paintBall(ctx, cx, cy, r, orientation, {
            base,
            stripe: look.stripe ? this.rgb(look.stripe) : null,
            mask: look.number !== null ? this.mask(look.number) : null,
            // light print on dark balls, dark on light ones (as the snooker balls)
            print: look.print ? (luminance(base) > 140 ? PRINT_DARK_RGB : PRINT_LIGHT_RGB) : null,
        });
    }

    /**
     * A white ball with a picture printed on it as the numbers are, turned to the viewer and the lamps
     *
     * @param draw draws the picture in black in a square of the size
     * @param ink how strong it is, 0 – 1
     */
    paintPrinted(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, draw: (c: CanvasRenderingContext2D, size: number) => void, ink: number): void {
        this.printed ??= renderMask(draw);
        this.paintBall(ctx, cx, cy, r, LIT_ORIENTATION, { base: DISC_RGB, stripe: null, mask: this.printed.map(each => each * ink), print: null });
    }

    private paintBall(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, orientation: Mat3, look: SurfaceLook): void {
        const pad = 2;
        const ix = Math.floor(cx - r) - pad;
        const iy = Math.floor(cy - r) - pad;
        const size = Math.ceil(2 * r) + 2 * pad + 2;
        const offscreen = this.getOffscreen(size);
        const c = offscreen.getContext('2d');
        if (!c) {
            return;
        }
        c.globalCompositeOperation = 'source-over';
        c.clearRect(0, 0, offscreen.width, offscreen.height);
        const x = cx - ix;
        const y = cy - iy;
        c.putImageData(this.surface(c, size, x, y, r, orientation, look), 0, 0);
        shadeBallSquare(c, x, y, r, size, this.clothRgb);
        c.globalCompositeOperation = 'destination-in';
        c.beginPath();
        c.arc(x, y, r, 0, TAU);
        c.fillStyle = '#000';
        c.fill();
        ctx.drawImage(offscreen, 0, 0, size, size, ix, iy, size, size);
    }

    /** The colours of the surface (see paintSurface), into an image of the size kept for the next ball */
    private surface(c: CanvasRenderingContext2D, size: number, x: number, y: number, r: number, m: Mat3, look: SurfaceLook): ImageData {
        if (this.image?.width !== size) {
            this.image = c.createImageData(size, size);
        }
        paintSurface(this.image.data, size, x, y, r, m, look);
        return this.image;
    }

    private mask(ballNumber: number): Float32Array {
        let mask = this.masks.get(ballNumber);
        if (!mask) {
            mask = renderDigitMask(ballNumber);
            this.masks.set(ballNumber, mask);
        }
        return mask;
    }

    private rgb(color: string): Rgb {
        let rgb = this.rgbCache.get(color);
        if (!rgb) {
            const hex = color.replace('#', '');
            rgb = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
            this.rgbCache.set(color, rgb);
        }
        return rgb;
    }

    private getOffscreen(size: number): HTMLCanvasElement {
        if (!this.offscreen || this.offscreen.width < size) {
            this.offscreen = document.createElement('canvas');
            this.offscreen.width = size;
            this.offscreen.height = size;
        }
        return this.offscreen;
    }
}

/**
 * The digits of the number in a MASK_SIZE square (1 = ink), the disc filling the square.
 */
function renderDigitMask(ballNumber: number): Float32Array {
    return renderMask(c => {
        const text = String(ballNumber);
        c.fillStyle = '#000';
        c.font = `800 ${(text.length > 1 ? 0.56 : 0.72) * MASK_SIZE}px "Segoe UI", Arial, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text, MASK_SIZE / 2, MASK_SIZE * 0.54);
    });
}

/** What is drawn in a MASK_SIZE square (1 = ink) */
function renderMask(draw: (c: CanvasRenderingContext2D, size: number) => void): Float32Array {
    const canvas = document.createElement('canvas');
    canvas.width = MASK_SIZE;
    canvas.height = MASK_SIZE;
    const c = canvas.getContext('2d');
    const mask = new Float32Array(MASK_SIZE * MASK_SIZE);
    if (!c) {
        return mask;
    }
    draw(c, MASK_SIZE);
    const data = c.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
    for (let i = 0; i < mask.length; i++) {
        mask[i] = data[4 * i + 3] / 255;
    }
    return mask;
}

/** The colours of a ball for paintSurface: the base, the stripe, the digit mask (MASK_SIZE²), the print */
export interface SurfaceLook {
    base: Rgb;
    stripe: Rgb | null;
    mask: Float32Array | null;
    print: Rgb | null;
}

/**
 * The colours of the surface: every pixel averages SUPERSAMPLING² points of the sphere seen from above
 * (orthographic); points outside the ball take the colour of its rim. Each point of the ball (in its own
 * coordinates): the number discs around ±x, the stripe around the equator (|z| small), the print around +x, the
 * base colour elsewhere.
 *
 * The hot loop of the painting of pool balls, every frame (SNKR-116): no objects in it, the colours added up as
 * numbers (the same arithmetic, so the same pixels, as when every point gave its [r, g, b]).
 */
export function paintSurface(data: Uint8ClampedArray, size: number, x: number, y: number, r: number, m: Mat3, look: SurfaceLook): void {
    const step = 1 / SUPERSAMPLING;
    const samples = SUPERSAMPLING * SUPERSAMPLING;
    const [baseR, baseG, baseB] = look.base;
    const { stripe, mask, print } = look;
    const [stripeR, stripeG, stripeB] = stripe ?? [0, 0, 0];
    const [printR, printG, printB] = print ?? [0, 0, 0];
    const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = m;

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
                    // screen = M · ball, so ball = Mᵀ · screen
                    const bx = m0 * dx + m3 * dy + m6 * dz;
                    const by = m1 * dx + m4 * dy + m7 * dz;
                    const bz = m2 * dx + m5 * dy + m8 * dz;
                    const ax = Math.abs(bx);
                    if (mask && ax > DISC_COS) {
                        // gnomonic projection onto the plane of the disc; the far disc is mirrored so the number
                        // reads right; the mask sampled bilinearly, 0 outside
                        const u = (((bx > 0 ? by : -by) / ax / DISC_TAN) * 0.5 + 0.5) * MASK_SIZE - 0.5;
                        const v = ((bz / ax / DISC_TAN) * 0.5 + 0.5) * MASK_SIZE - 0.5;
                        const x0 = Math.floor(u);
                        const y0 = Math.floor(v);
                        const fx = u - x0;
                        const fy = v - y0;
                        const left = x0 >= 0 && x0 < MASK_SIZE;
                        const right = x0 + 1 >= 0 && x0 + 1 < MASK_SIZE;
                        const top = y0 >= 0 && y0 < MASK_SIZE;
                        const bottom = y0 + 1 >= 0 && y0 + 1 < MASK_SIZE;
                        const in00 = left && top ? mask[y0 * MASK_SIZE + x0] : 0;
                        const in10 = right && top ? mask[y0 * MASK_SIZE + x0 + 1] : 0;
                        const in01 = left && bottom ? mask[(y0 + 1) * MASK_SIZE + x0] : 0;
                        const in11 = right && bottom ? mask[(y0 + 1) * MASK_SIZE + x0 + 1] : 0;
                        const ink = (in00 * (1 - fx) + in10 * fx) * (1 - fy) + (in01 * (1 - fx) + in11 * fx) * fy;
                        red += DISC_RGB[0] + (DIGIT_RGB[0] - DISC_RGB[0]) * ink;
                        green += DISC_RGB[1] + (DIGIT_RGB[1] - DISC_RGB[1]) * ink;
                        blue += DISC_RGB[2] + (DIGIT_RGB[2] - DISC_RGB[2]) * ink;
                    } else if (stripe && Math.abs(bz) < STRIPE_HALF_WIDTH) {
                        red += stripeR;
                        green += stripeG;
                        blue += stripeB;
                    } else if (print && bx > PRINT_COS && isOnPrint(by / bx, bz / bx)) {
                        red += baseR + (printR - baseR) * PRINT_ALPHA;
                        green += baseG + (printG - baseG) * PRINT_ALPHA;
                        blue += baseB + (printB - baseB) * PRINT_ALPHA;
                    } else {
                        red += baseR;
                        green += baseG;
                        blue += baseB;
                    }
                }
            }
            const index = 4 * (py * size + px);
            data[index] = red / samples;
            data[index + 1] = green / samples;
            data[index + 2] = blue / samples;
            data[index + 3] = 255;
        }
    }
}

/** The print: a ring with a line inside (u, v: the gnomonic projection around +x) */
function isOnPrint(u: number, v: number): boolean {
    return Math.abs(Math.hypot(u, v) - PRINT_RING) < PRINT_HALF_LINE || (Math.abs(v) < PRINT_HALF_LINE && Math.abs(u) < PRINT_LINE_HALF_LENGTH);
}

function luminance([r, g, b]: Rgb): number {
    return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * TV style shading of a ball painted in a square (filled edge to edge, cut to the circle afterwards): darker
 * edge, the cloth reflected from below, the lamps above.
 */
function shadeBallSquare(c: CanvasRenderingContext2D, x: number, y: number, r: number, size: number, clothRgb: string): void {
    const shade = c.createRadialGradient(x - 0.25 * r, y - 0.35 * r, 0, x - 0.05 * r, y - 0.05 * r, 1.12 * r);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
    shade.addColorStop(0.3, 'rgba(255, 255, 255, 0.05)');
    shade.addColorStop(0.55, 'rgba(0, 0, 0, 0.05)');
    shade.addColorStop(0.85, 'rgba(0, 0, 0, 0.38)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.78)');
    c.fillStyle = shade;
    c.fillRect(0, 0, size, size);

    const bounce = c.createRadialGradient(x + 0.3 * r, y + 0.62 * r, 0, x + 0.3 * r, y + 0.62 * r, 0.75 * r);
    bounce.addColorStop(0, `rgba(${clothRgb}, 0.45)`);
    bounce.addColorStop(1, `rgba(${clothRgb}, 0)`);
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
