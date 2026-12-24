import { BallPainter } from './BallPainter';
import type { BallLook } from './BallPainter';
import { angle, distance, length, normalize } from './geometry';
import type { Pocket, TableGeometry, XY } from './geometry';
import { apply, randomOrientation, roll, spin } from './orientation';
import type { Mat3 } from './orientation';
import { renderTableArtwork, TABLE_ARTWORK_MARGIN } from './tableArtwork';
import { CLASSIC_APPEARANCE, CLOTH_RGB } from './tableAppearance';
import type { TableAppearance } from './tableAppearance';
import { renderTableLook } from './tableLooks';

const BALL_STROKE_WIDTH = 0.3;
const BALL_STROKE_OFFSET = 0;

/** The called ball and pocket (TableRenderer.paintCall) */
const CALL_COLOR = '#f2c14e';
const CALL_HINT_COLOR = 'rgba(242, 193, 78, 0.45)';

export type SnookerBallColor = 'white' | 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';

/**
 * A snooker ball (the white with dots, the colours with a small faint print) or a ball painted by BallPainter
 * (e.g. a numbered pool ball).
 */
export type BallAppearance = SnookerBallColor | BallLook;

/**
 * A ball to draw (table units).
 */
export interface DrawnBall extends XY {
    /** Anything telling the balls apart, the same in every frame (e.g. the ball object of the game) */
    id: unknown;
    radius: number;
    look: BallAppearance;
    potted: boolean;
    /** Moved on the screen (px), e.g. the cue ball being dragged */
    offset?: XY;
    /** Arrows of a ball the pointer can move; 'active' while the pointer is on it */
    moveArrows?: 'idle' | 'active' | null;
}

/**
 * A ball after one frame of the motion (TableRenderer.advanceFrame).
 */
export interface MovingBall extends DrawnBall {
    /** Table units per frame; a ball falling into a pocket keeps going this way */
    velocity: XY;
    /** How far the surface of the ball moved in this frame on top of the rolling (a sliding ball), table units */
    slip?: XY;
    /** Turn around the vertical axis in this frame (side spin), radians, clockwise on the screen */
    spin?: number;
}

/**
 * The cue behind the ball, pointing at the aim.
 */
export interface Cue {
    ball: XY & { radius: number };
    /** Screen position the cue points at */
    aim: XY;
    /** Screen distance between the tip and the ball */
    distance: number;
    /** How far the cue is moved to the right of the line of the shot, seen along it (ball radii); below 0: to the left */
    side?: number;
}

/**
 * The ghost ball under the pointer.
 */
export interface Ghost {
    /** Screen position */
    position: XY;
    /** Table units */
    radius: number;
    /** How blurred the edge is (ball radii, SNKR-85: a less exact player); 0 or none: sharp */
    blur?: number;
}

/**
 * What is called for the shot and what can be picked (TableRenderer.paintCall).
 */
export interface CallMarks {
    ball: (XY & { radius: number }) | null;
    /** Index in TableGeometry.pockets */
    pocket: number | null;
    /** The pockets to pick from */
    pocketHints: number[];
    /** The called rails, in order (bank pool) */
    rails: [XY, XY][];
    /** The rails to pick from */
    railHints: [XY, XY][];
}

/** How the plan of a player is drawn: thin half transparent lines, or as the pen of a TV commentator */
export type PlanStyle = 'subtle' | 'telestrator';

/**
 * The plan of the game of a player (TableRenderer.paintPlan), in the order of play.
 */
export interface PlanMarks {
    style: PlanStyle;
    steps: {
        /** The number of the step in the plan */
        number: number;
        ball: XY & { radius: number };
        /** Index in TableGeometry.pockets */
        pocket: number | null;
        /** The ways of the object balls (table units), the one into the pocket last: off the cushions, through other balls */
        ways: XY[][];
        /** The way of the cue ball to the first ball ([]: not known) */
        cueWay: XY[];
        /** Where the cue ball should stop after the shot */
        cueBallAt: XY | null;
    }[];
    /** The path of the cue ball (table units) */
    cuePath: XY[];
}

const PLAN_YELLOW = '#ffd23f';
/** The next steps of the plan are fainter than the one to play now (SNKR-151) */
const PLAN_NEXT_ALPHA = 0.5;
/**
 * The lines of a shot only thought about (SNKR-152): the dashes (px), how fast they run (px/s), the colour and the widths,
 * the ball hit thicker than the cue ball
 */
const TRY_DASH = [7, 8];
const TRY_SPEED = 20;
const TRY_COLOR = 'rgba(176, 222, 255, 0.5)';
const TRY_WIDTH = { cueBall: 1.3, ball: 3 };

const BALL_COLORS: Record<SnookerBallColor, string> = {
    white: '#f2eee3',
    red: '#c4122f',
    yellow: '#f2c00f',
    green: '#0b7a3e',
    brown: '#6e3b1c',
    blue: '#1b4fb8',
    pink: '#f27fa6',
    black: '#151515',
};

const TABLE_ARTWORK_RESIZE_DELAY = 150;

/**
 * Marks on the cue ball surface (6 dots on the axes, like a "measles" training ball), so that rolling is visible.
 */
const MARK_DIRECTIONS: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const MARK_ANGULAR_RADIUS = 0.17;
const CUE_BALL_MARK_COLOR = '#c8102e';

/**
 * Print on the colored balls (one per ball, in the ball's own coordinates).
 */
const LOGO_DIRECTION: [number, number, number] = [0, 0, 1];
const LOGO_TANGENT: [number, number, number] = [1, 0, 0];
const LOGO_ANGULAR_RADIUS = 0.12;
const LOGO_ALPHA = 0.32;
const LOGO_LIGHT_COLOR = '255, 255, 255';
const LOGO_DARK_COLOR = '120, 20, 20';

const POTTING_ANIMATION_DURATION = 380;

interface BallRenderState {
    orientation: Mat3;
    lastPosition: XY;
    lastVelocity: XY;
    lastPotted: boolean;
}

interface PottingAnimation {
    ball: DrawnBall;
    from: XY;
    pocket: Pocket;
    velocity: XY;
    startTime: number;
    lastScreenPosition?: XY;
}

const ZERO: XY = { x: 0, y: 0 };

/**
 * Draws the table, the balls (rolling with the motion, falling into the pockets), the cue and the marks of the game
 * on a canvas, from plain data. The table artwork goes to an image under the canvas, the cue is an image above it.
 */
export class TableRenderer {
    private readonly ballStates = new Map<unknown, BallRenderState>();
    private readonly pottingAnimations = new Map<unknown, PottingAnimation>();
    private animationFrameRequested = false;
    private repaintCallback: () => void = () => undefined;
    private geometry: TableGeometry | null = null;
    private backgroundImage: HTMLImageElement | null = null;
    private containerElement: HTMLElement | null = null;
    canvasElement: HTMLCanvasElement | null = null;
    private context: CanvasRenderingContext2D | null = null;
    private backgroundImageElement: HTMLImageElement | null = null;
    private cueElement: HTMLImageElement | null = null;
    private tableArtworkTimer = 0;
    private tableArtworkRequest = 0;
    private tableArtworkUrl: string | null = null;
    private appearance: TableAppearance = CLASSIC_APPEARANCE;
    /** The colour of the cloth reflected at the bottom of the balls ("r, g, b") */
    private clothReflection = CLOTH_RGB.green.join(', ');
    private ballPainter = new BallPainter(this.clothReflection);

    isMounted(): boolean {
        return !!this.containerElement;
    }

    /**
     * Called when the renderer needs a repaint on its own (e.g. potting animation after all balls stopped).
     */
    setRepaintCallback(callback: () => void): this {
        this.repaintCallback = callback;
        return this;
    }

    private getBallState(ball: DrawnBall & { velocity?: XY }): BallRenderState {
        let state = this.ballStates.get(ball.id);
        if (!state) {
            state = {
                orientation: randomOrientation(),
                lastPosition: { x: ball.x, y: ball.y },
                lastVelocity: { ...(ball.velocity ?? ZERO) },
                lastPotted: ball.potted,
            };
            this.ballStates.set(ball.id, state);
        }
        return state;
    }

    /**
     * Stores the current positions without rotating the balls (balls may have been moved without rolling:
     * re-spotted, undo, cue ball in hand).
     */
    startShot(balls: MovingBall[]): void {
        balls.forEach((ball) => {
            const state = this.getBallState(ball);
            state.lastPosition = { x: ball.x, y: ball.y };
            state.lastVelocity = { ...ball.velocity };
            state.lastPotted = ball.potted;
        });
    }

    /**
     * Updates the ball orientations after one frame of the motion and starts potting animations of the balls potted
     * in this frame.
     */
    advanceFrame(balls: MovingBall[]): void {
        if (!this.isMounted() || !this.geometry) {
            return;
        }

        balls.forEach((ball) => {
            const state = this.getBallState(ball);

            if (ball.potted) {
                if (!state.lastPotted) {
                    this.startPottingAnimation(ball, state);
                }
            } else if (!state.lastPotted) {
                const radius = this.getScreenSize(ball.radius);
                const displacement = this.getScreenVector({ x: ball.x - state.lastPosition.x, y: ball.y - state.lastPosition.y });
                const slip = this.getScreenVector(ball.slip ?? ZERO);
                state.orientation = roll(state.orientation, displacement.x + slip.x, displacement.y + slip.y, radius);
                state.orientation = spin(state.orientation, ball.spin ?? 0);
            }

            state.lastPosition = { x: ball.x, y: ball.y };
            state.lastVelocity = { ...ball.velocity };
            state.lastPotted = ball.potted;
        });
    }

    private startPottingAnimation(ball: MovingBall, state: BallRenderState): void {
        const position = { x: ball.x, y: ball.y };
        const pockets = this.getGeometry().pockets;
        if (!pockets.length) {
            return;
        }
        const pocket = pockets.reduce((nearest, candidate) => distance(candidate, position) < distance(nearest, position) ? candidate : nearest);

        this.pottingAnimations.set(ball.id, {
            ball: { id: ball.id, x: ball.x, y: ball.y, radius: ball.radius, look: ball.look, potted: true },
            from: position,
            pocket,
            velocity: { ...state.lastVelocity },
            startTime: performance.now(),
        });
        this.requestAnimationRepaint();
    }

    private requestAnimationRepaint(): void {
        if (this.animationFrameRequested) {
            return;
        }
        this.animationFrameRequested = true;
        window.requestAnimationFrame(() => {
            this.animationFrameRequested = false;
            this.repaintCallback();
        });
    }

    /**
     * Converts a vector in table coordinates to screen coordinates (see getScreenPosition).
     */
    private getScreenVector(tableVector: XY): XY {
        const scale = this.getScale();
        return { x: tableVector.y * scale, y: -tableVector.x * scale };
    }

    /**
     * The table, and the image drawn under the balls instead of the table artwork (then without the frame around
     * the table).
     */
    setTable(geometry: TableGeometry, backgroundImage: HTMLImageElement | null = null): this {
        // other lines on a table of the same size (the break box): the size of the canvas does not tell, draw it again
        const sameLines = !this.geometry || JSON.stringify(this.geometry.pool) === JSON.stringify(geometry.pool);
        this.geometry = geometry;
        this.backgroundImage = backgroundImage;
        if (!sameLines && !backgroundImage && this.canvasElement?.width) {
            this.scheduleTableArtwork();
        }
        return this;
    }

    /**
     * How the table artwork looks (SNKR-30): the look of the frame and the colour of the cloth (reflected on the balls
     * too); drawn again when it changes.
     */
    setAppearance(appearance: TableAppearance): this {
        if (appearance.look === this.appearance.look && appearance.cloth === this.appearance.cloth) {
            return this;
        }
        this.appearance = { ...appearance };
        this.clothReflection = CLOTH_RGB[appearance.cloth].join(', ');
        this.ballPainter = new BallPainter(this.clothReflection);
        if (this.geometry && !this.backgroundImage && this.canvasElement?.width) {
            this.scheduleTableArtwork();
        }
        return this;
    }

    mount(containerElement: HTMLElement, canvasElement: HTMLCanvasElement, backgroundImageElement: HTMLImageElement, cueElement: HTMLImageElement): this {
        this.containerElement = containerElement;
        this.canvasElement = canvasElement;
        this.context = canvasElement.getContext('2d');
        this.backgroundImageElement = backgroundImageElement;
        this.cueElement = cueElement;
        this.invalidateCanvasSize();
        return this;
    }

    private getGeometry(): TableGeometry {
        if (!this.geometry) {
            throw new Error('Table is not set');
        }
        return this.geometry;
    }

    private getCanvas(): HTMLCanvasElement {
        if (!this.canvasElement) {
            throw new Error('Renderer is not mounted');
        }
        return this.canvasElement;
    }

    private getContext(): CanvasRenderingContext2D {
        if (!this.context) {
            throw new Error('Renderer is not mounted');
        }
        return this.context;
    }

    /**
     * Margin around the table (table units) for the frame of the table artwork. Tables with their own background
     * image draw only the table itself.
     */
    private getMargin(): number {
        return this.backgroundImage ? 0 : TABLE_ARTWORK_MARGIN;
    }

    private getViewLength(): number {
        return this.getGeometry().length + 2 * this.getMargin();
    }

    private getViewWidth(): number {
        return this.getGeometry().width + 2 * this.getMargin();
    }

    /**
     * Screen pixels per table unit.
     */
    private getScale(): number {
        return this.getCanvas().width / this.getViewLength();
    }

    invalidateCanvasSize(): void {
        if (!this.geometry || !this.containerElement || !this.canvasElement || !this.backgroundImageElement || !this.cueElement) {
            return;
        }

        let height = this.containerElement.offsetHeight;
        let width = height * this.getViewLength() / this.getViewWidth();

        if (width > this.containerElement.offsetWidth) {
            height = height * this.containerElement.offsetWidth / width;
            width = this.containerElement.offsetWidth;
        }

        width = Math.round(width);
        height = Math.round(height);

        if (this.canvasElement.width === width && this.canvasElement.height === height) {
            return;
        }

        this.canvasElement.width = width;
        this.canvasElement.height = height;
        this.canvasElement.style.width = `${width}px`;
        this.canvasElement.style.height = `${height}px`;
        this.backgroundImageElement.width = width;
        this.backgroundImageElement.height = height;

        if (this.backgroundImage) {
            this.backgroundImageElement.src = this.backgroundImage.src;
        } else {
            this.scheduleTableArtwork();
        }

        this.cueElement.setAttribute('width', this.getScreenSize(this.geometry.length * 0.4).toFixed(0));
    }

    /**
     * The table artwork takes a few hundred ms, so while the window is being resized the old image is only stretched
     * and the new one is rendered after the size stops changing.
     */
    private scheduleTableArtwork(): void {
        window.clearTimeout(this.tableArtworkTimer);
        this.tableArtworkTimer = window.setTimeout(() => this.renderTableArtwork(), this.tableArtworkUrl ? TABLE_ARTWORK_RESIZE_DELAY : 0);
    }

    private renderTableArtwork(): void {
        if (!this.canvasElement || !this.backgroundImageElement) {
            return;
        }

        const pixelRatio = window.devicePixelRatio || 1;
        const widthPx = Math.round(this.canvasElement.width * pixelRatio);
        const heightPx = Math.round(this.canvasElement.height * pixelRatio);
        const scale = widthPx / this.getViewLength();
        const { look, cloth } = this.appearance;
        const artwork = look === 'classic'
            ? renderTableArtwork(this.getGeometry(), widthPx, heightPx, scale, CLOTH_RGB[cloth])
            : renderTableLook(look, CLOTH_RGB[cloth], this.getGeometry(), widthPx, heightPx, scale);

        const request = ++this.tableArtworkRequest;
        artwork.toBlob((blob) => {
            if (!blob || request !== this.tableArtworkRequest || !this.backgroundImageElement) {
                return;
            }
            if (this.tableArtworkUrl) {
                URL.revokeObjectURL(this.tableArtworkUrl);
            }
            this.tableArtworkUrl = URL.createObjectURL(blob);
            this.backgroundImageElement.src = this.tableArtworkUrl;
        });
    }

    /**
     * The balls (the potted ones are skipped) with their shadows, the balls falling into the pockets and the ghost
     * ball.
     */
    paintCanvas(balls: DrawnBall[], ghost: Ghost | null = null): void {
        if (!this.isMounted()) {
            return;
        }

        const canvas = this.getCanvas();
        this.getContext().clearRect(0, 0, canvas.width, canvas.height);

        this.paintPottingAnimations();

        balls.forEach((ball) => {
            if (ball.potted) {
                return;
            }
            const position = this.getScreenPosition(ball);
            const offset = ball.offset ?? ZERO;
            this.paintBallShadow(position.x + offset.x, position.y + offset.y, this.getScreenSize(ball.radius));
        });

        balls.forEach((ball) => {
            if (ball.potted) {
                return;
            }
            this.paintBall(ball);
            if (ball.moveArrows) {
                this.paintMoveArrows(ball, ball.moveArrows === 'active');
            }
        });

        if (ghost) {
            this.paintGhost(ghost);
        }
    }

    /**
     * Shows the cue (null hides it).
     */
    paintCue(cue: Cue | null): void {
        if (!this.isMounted() || !this.cueElement) {
            return;
        }

        this.cueElement.setAttribute('style', this.computeCueStyle(cue));
    }

    computeCueStyle(cue: Cue | null): string {
        if (!cue || !this.cueElement) {
            return 'display: none';
        }

        const cueBallScreenRadius = this.getScreenSize(cue.ball.radius);
        const cueTipScreenPosition = this.getScreenPosition(cue.ball);
        const aimTablePosition = this.getTablePosition(cue.aim);

        const top = cueTipScreenPosition.y - this.cueElement.offsetHeight / 2;
        const left = cueTipScreenPosition.x + cue.distance + cueBallScreenRadius;
        const transformOriginX = -(cueBallScreenRadius + cue.distance);
        // not turned the cue lies to the right of the ball and shoots to the left of the screen: its right side is up
        const rotateAngle = 90 + angle({ x: aimTablePosition.x - cue.ball.x, y: aimTablePosition.y - cue.ball.y }) * 180 / Math.PI;
        return `display: block; top: ${top}px; left: ${left}px; transform-origin: ${transformOriginX}px 50%; transform: rotate(${rotateAngle}deg) translateY(${-(cue.side ?? 0) * cueBallScreenRadius}px)`;
    }

    paintBall(ball: DrawnBall): void {
        if (!this.isMounted()) {
            return;
        }

        const screenBallPosition = this.getScreenPosition(ball);
        const offset = ball.offset ?? ZERO;
        this.drawBall(ball, screenBallPosition.x + offset.x, screenBallPosition.y + offset.y, this.getScreenSize(ball.radius));
    }

    /**
     * Draws the ball (TV style), centered at (cx, cy) with radius r (screen units): base color, rotation marks
     * (dots on the cue ball, a small faint print on the other balls), then shading and highlights on top.
     */
    private drawBall(ball: DrawnBall, cx: number, cy: number, r: number): void {
        const context = this.getContext();
        const look = ball.look;
        const orientation = this.getBallState(ball).orientation;
        if (typeof look !== 'string') {
            this.ballPainter.paint(context, cx, cy, r, orientation, look);
            return;
        }

        context.save();
        TableRenderer.fillCircle(context, cx, cy, r, BALL_COLORS[look] ?? BALL_COLORS.white);
        if (look === 'white') {
            this.drawBallMarks(cx, cy, r, orientation, CUE_BALL_MARK_COLOR);
        } else {
            this.drawBallLogo(cx, cy, r, orientation, look === 'yellow' || look === 'pink' ? LOGO_DARK_COLOR : LOGO_LIGHT_COLOR);
        }
        TableRenderer.shadeBall(context, cx, cy, r, this.clothReflection);
        context.restore();
    }

    /**
     * Soft contact shadow on the cloth; painted for all balls before the balls themselves.
     */
    private paintBallShadow(cx: number, cy: number, r: number): void {
        const context = this.getContext();
        TableRenderer.fillSoftCircle(context, cx + 0.2 * r, cy + 0.3 * r, 1.4 * r, [[0, 'rgba(0, 0, 0, 0.35)'], [0.7, 'rgba(0, 0, 0, 0.15)'], [1, 'rgba(0, 0, 0, 0)']]);
        TableRenderer.fillSoftCircle(context, cx + 0.05 * r, cy + 0.1 * r, 1.05 * r, [[0, 'rgba(0, 0, 0, 0.7)'], [0.85, 'rgba(0, 0, 0, 0.45)'], [1, 'rgba(0, 0, 0, 0)']]);
    }

    /**
     * TV style shading: darker edge, reflection of the cloth from below, elongated highlight of the lamps above
     * the table and a small sharp highlight.
     */
    private static shadeBall(context: CanvasRenderingContext2D, cx: number, cy: number, r: number, cloth: string): void {
        const shade = context.createRadialGradient(cx - 0.25 * r, cy - 0.35 * r, 0, cx - 0.05 * r, cy - 0.05 * r, 1.12 * r);
        shade.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
        shade.addColorStop(0.3, 'rgba(255, 255, 255, 0.05)');
        shade.addColorStop(0.55, 'rgba(0, 0, 0, 0.05)');
        shade.addColorStop(0.85, 'rgba(0, 0, 0, 0.38)');
        shade.addColorStop(1, 'rgba(0, 0, 0, 0.78)');
        TableRenderer.fillCircle(context, cx, cy, r, shade);

        const bounce = context.createRadialGradient(cx + 0.3 * r, cy + 0.62 * r, 0, cx + 0.3 * r, cy + 0.62 * r, 0.75 * r);
        bounce.addColorStop(0, `rgba(${cloth}, 0.45)`);
        bounce.addColorStop(1, `rgba(${cloth}, 0)`);
        TableRenderer.fillCircle(context, cx, cy, r, bounce);

        context.save();
        context.translate(cx - 0.15 * r, cy - 0.5 * r);
        context.rotate(-0.15);
        context.scale(1, 0.38);
        const highlight = context.createRadialGradient(0, 0, 0, 0, 0, 0.42 * r);
        highlight.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        highlight.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
        highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
        TableRenderer.fillCircle(context, 0, 0, 0.42 * r, highlight);
        context.restore();

        TableRenderer.fillCircle(context, cx - 0.3 * r, cy - 0.5 * r, Math.max(0.6, 0.07 * r), 'rgba(255, 255, 255, 0.95)');
    }

    private static fillCircle(context: CanvasRenderingContext2D, cx: number, cy: number, r: number, fillStyle: string | CanvasGradient): void {
        context.beginPath();
        context.arc(cx, cy, r, 0, 2 * Math.PI);
        context.fillStyle = fillStyle;
        context.fill();
    }

    private static fillSoftCircle(context: CanvasRenderingContext2D, cx: number, cy: number, r: number, stops: [number, string][]): void {
        const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, r);
        stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
        TableRenderer.fillCircle(context, cx, cy, r, gradient);
    }

    /**
     * Small print on the ball surface (a ring with a short line inside), so that rolling is visible also on the
     * colored balls without dots. Orthographic projection like the dots; it fades out near the edge of the ball.
     */
    private drawBallLogo(cx: number, cy: number, r: number, orientation: Mat3, rgb: string): void {
        const [vx, vy, vz] = apply(orientation, ...LOGO_DIRECTION);
        if (vz <= 0.02) {
            return;
        }

        const context = this.getContext();
        const toScreen = (x: number, y: number, z: number): [number, number] => {
            const length = Math.hypot(x, y, z);
            const [sx, sy] = apply(orientation, x / length, y / length, z / length);
            return [cx + r * sx, cy + r * sy];
        };
        const ringRadius = r * Math.sin(LOGO_ANGULAR_RADIUS);
        const ringDepth = Math.cos(LOGO_ANGULAR_RADIUS);
        const lineHalfLength = LOGO_ANGULAR_RADIUS * 0.55;
        const [d0, d1, d2] = LOGO_DIRECTION;
        const [t0, t1, t2] = LOGO_TANGENT;

        context.save();
        context.beginPath();
        context.arc(cx, cy, r, 0, 2 * Math.PI);
        context.clip();
        context.strokeStyle = `rgba(${rgb}, ${(LOGO_ALPHA * Math.min(1, vz * 4)).toFixed(3)})`;
        context.lineWidth = Math.max(0.6, 0.035 * r);
        context.lineCap = 'round';
        context.beginPath();
        context.ellipse(cx + r * ringDepth * vx, cy + r * ringDepth * vy, ringRadius * vz, ringRadius, Math.atan2(vy, vx), 0, 2 * Math.PI);
        context.stroke();
        const [x1, y1] = toScreen(d0 + lineHalfLength * t0, d1 + lineHalfLength * t1, d2 + lineHalfLength * t2);
        const [x2, y2] = toScreen(d0 - lineHalfLength * t0, d1 - lineHalfLength * t1, d2 - lineHalfLength * t2);
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
        context.restore();
    }

    private drawBallMarks(cx: number, cy: number, r: number, orientation: Mat3, color: string): void {
        const context = this.getContext();
        const sinMark = Math.sin(MARK_ANGULAR_RADIUS);
        const markRadius = r * sinMark;

        context.save();
        context.beginPath();
        context.arc(cx, cy, r, 0, 2 * Math.PI);
        context.clip();
        context.fillStyle = color;
        MARK_DIRECTIONS.forEach(([x, y, z]) => {
            const [vx, vy, vz] = apply(orientation, x, y, z);
            if (vz <= -sinMark) {
                return;
            }
            // Orthographic projection from above: the dot gets flattened towards the edge of the ball
            context.globalAlpha = Math.min(1, Math.max(0, (vz + 0.1) * 4));
            context.beginPath();
            context.ellipse(cx + r * vx, cy + r * vy, markRadius * Math.max(0.02, vz), markRadius, Math.atan2(vy, vx), 0, 2 * Math.PI);
            context.fill();
        });
        context.restore();
    }

    /**
     * Ball falling into the pocket: it keeps moving towards the far side of the pocket, gets smaller (further from
     * the camera), darker (shadow inside the pocket) and is clipped by the pocket hole.
     */
    private paintPottingAnimations(): void {
        if (!this.pottingAnimations.size) {
            return;
        }

        const context = this.getContext();
        const now = performance.now();

        this.pottingAnimations.forEach((animation, id) => {
            // The animation is finished even if the ball was already re-spotted (e.g. the cue ball is put back
            // as soon as all the balls stop)
            const progress = (now - animation.startTime) / POTTING_ANIMATION_DURATION;
            if (progress >= 1) {
                this.pottingAnimations.delete(id);
                return;
            }

            const potCenter = this.getScreenPosition(animation.pocket);
            const potRadius = this.getScreenSize(animation.pocket.radius);
            const ballRadius = this.getScreenSize(animation.ball.radius);
            const from = this.getScreenPosition(animation.from);
            const speed = this.getScreenVector(animation.velocity);
            const direction = normalize(length(speed) ? speed : { x: potCenter.x - from.x, y: potCenter.y - from.y });

            // Target slightly behind the center of the pocket, in the direction the ball was moving
            const target = { x: potCenter.x + potRadius * 0.3 * direction.x, y: potCenter.y + potRadius * 0.3 * direction.y };
            const eased = 1 - (1 - progress) ** 3;
            const x = from.x + (target.x - from.x) * eased;
            const y = from.y + (target.y - from.y) * eased;
            const r = ballRadius * (1 - 0.35 * progress);

            // Keeps rolling while falling in
            const state = this.getBallState(animation.ball);
            const last = animation.lastScreenPosition ?? from;
            state.orientation = roll(state.orientation, x - last.x, y - last.y, r);
            animation.lastScreenPosition = { x, y };

            context.save();
            context.beginPath();
            context.arc(potCenter.x, potCenter.y, potRadius + 2 * ballRadius * (1 - progress), 0, 2 * Math.PI);
            context.clip();
            context.globalAlpha = progress < 0.7 ? 1 : (1 - progress) / 0.3;
            this.drawBall(animation.ball, x, y, r);
            context.beginPath();
            context.arc(x, y, r, 0, 2 * Math.PI);
            context.fillStyle = `rgba(0, 0, 0, ${(0.8 * progress).toFixed(3)})`;
            context.fill();
            context.restore();
        });

        if (this.pottingAnimations.size) {
            this.requestAnimationRepaint();
        }
    }

    private paintMoveArrows(ball: DrawnBall, active: boolean): void {
        const context = this.getContext();
        const position = this.getScreenPosition(ball);
        const offset = ball.offset ?? ZERO;
        const x = position.x + offset.x;
        const y = position.y + offset.y;
        const r = this.getScreenSize(ball.radius);

        context.beginPath();
        context.moveTo(x, y);

        context.lineTo(x, y + r * 0.6);
        context.lineTo(x + r * 0.2, y + r * 0.4);
        context.lineTo(x - r * 0.2, y + r * 0.4);
        context.lineTo(x, y + r * 0.6);
        context.lineTo(x, y);

        context.lineTo(x, y - r * 0.6);
        context.lineTo(x + r * 0.2, y - r * 0.4);
        context.lineTo(x - r * 0.2, y - r * 0.4);
        context.lineTo(x, y - r * 0.6);
        context.lineTo(x, y);

        context.lineTo(x + r * 0.6, y);
        context.lineTo(x + r * 0.4, y + r * 0.2);
        context.lineTo(x + r * 0.4, y - r * 0.2);
        context.lineTo(x + r * 0.6, y);
        context.lineTo(x, y);

        context.lineTo(x - r * 0.6, y);
        context.lineTo(x - r * 0.4, y + r * 0.2);
        context.lineTo(x - r * 0.4, y - r * 0.2);
        context.lineTo(x - r * 0.6, y);
        context.lineTo(x, y);

        context.strokeStyle = active ? '#aaa' : '#666';
        context.lineWidth = 2;
        context.stroke();
    }

    private paintGhost({ position, radius, blur = 0 }: Ghost): void {
        const context = this.getContext();
        const screenGhostRadius = this.getScreenSize(radius);

        if (blur > 0) {
            // the edge spread over the blur: as sure of the point as the hand is
            const inner = screenGhostRadius * Math.max(0, 1 - blur);
            const outer = screenGhostRadius * (1 + blur);
            const gradient = context.createRadialGradient(position.x, position.y, inner, position.x, position.y, outer);
            gradient.addColorStop(0, 'rgba(255, 255, 255, 0.7)');
            gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
            context.beginPath();
            context.arc(position.x, position.y, outer, 0, 2 * Math.PI, false);
            context.fillStyle = gradient;
            context.fill();
            return;
        }

        context.beginPath();
        context.arc(position.x, position.y, screenGhostRadius + BALL_STROKE_OFFSET, 0, 2 * Math.PI, false);
        context.fillStyle = 'rgba(255, 255, 255, 0.7)';
        context.fill();
        context.strokeStyle = '#000';
        context.lineWidth = BALL_STROKE_WIDTH;
        context.stroke();
    }

    /**
     * The called ball and pocket: golden rings; the called rails (bank pool): golden lines with their order; the
     * pockets and the rails to pick from (while calling) are marked faintly.
     */
    paintCall({ ball, pocket, pocketHints, rails, railHints }: CallMarks): void {
        if (!this.isMounted()) {
            return;
        }

        const context = this.getContext();
        const geometry = this.getGeometry();
        const ring = (center: XY, radius: number, color: string, width: number): void => {
            const position = this.getScreenPosition(center);
            context.beginPath();
            context.arc(position.x, position.y, this.getScreenSize(radius), 0, 2 * Math.PI, false);
            context.strokeStyle = color;
            context.lineWidth = width;
            context.stroke();
        };

        geometry.pockets.forEach((each, index) => {
            if (index === pocket) {
                ring(each, each.radius, CALL_COLOR, 3);
            } else if (pocketHints.includes(index)) {
                ring(each, each.radius, CALL_HINT_COLOR, 1.5);
            }
        });
        if (ball) {
            ring(ball, ball.radius * 1.35, CALL_COLOR, 2.5);
        }

        const line = ([from, to]: [XY, XY], color: string, width: number): void => {
            const start = this.getScreenPosition(from);
            const end = this.getScreenPosition(to);
            context.beginPath();
            context.moveTo(start.x, start.y);
            context.lineTo(end.x, end.y);
            context.strokeStyle = color;
            context.lineWidth = width;
            context.lineCap = 'round';
            context.stroke();
        };
        railHints.forEach(hint => line(hint, CALL_HINT_COLOR, 2));
        rails.forEach(rail => line(rail, CALL_COLOR, 4));
        // the order of the rails, drawn on the cushion by the middle of each rail (not over the balls)
        const tableCenter = this.getScreenPosition({ x: geometry.width / 2, y: geometry.length / 2 });
        rails.forEach(([from, to], index) => {
            const middle = this.getScreenPosition({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
            const outward = normalize({ x: middle.x - tableCenter.x, y: middle.y - tableCenter.y }, this.getScreenSize(1.3));
            const at = { x: middle.x + outward.x, y: middle.y + outward.y };
            context.beginPath();
            context.arc(at.x, at.y, this.getScreenSize(1.1), 0, 2 * Math.PI, false);
            context.fillStyle = CALL_COLOR;
            context.fill();
            context.fillStyle = '#1a1a1a';
            context.font = `bold ${Math.round(this.getScreenSize(1.4))}px system-ui, sans-serif`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(String(index + 1), at.x, at.y + 1);
        });
    }

    /**
     * The plan of a player: the balls in order with their numbers, the lines to the pockets, where the cue ball should
     * stop and its path.
     */
    paintPlan(marks: PlanMarks): void {
        if (!this.isMounted()) {
            return;
        }
        const context = this.getContext();
        context.save();
        if (marks.style === 'subtle') {
            this.paintPlanSubtle(context, marks);
        } else {
            this.paintPlanTelestrator(context, marks);
        }
        context.restore();
    }

    /**
     * The lines of a shot a player only thinks about: faint, blue, the dashes run along them - not to be taken for the plan.
     *
     * @param ways the ways of the cue ball (to the ball and after it) and of the ball hit
     * @param time ms
     */
    paintTry({ cueBall, ball }: { cueBall: XY[][]; ball: XY[] }, time: number): void {
        if (!this.isMounted()) {
            return;
        }
        const context = this.getContext();
        context.save();
        context.setLineDash(TRY_DASH);
        context.lineDashOffset = -(time / 1000 * TRY_SPEED) % (TRY_DASH[0] + TRY_DASH[1]);
        context.lineJoin = 'round';
        context.strokeStyle = TRY_COLOR;
        const lines = [...cueBall.map(way => ({ way, width: TRY_WIDTH.cueBall })), { way: ball, width: TRY_WIDTH.ball }];
        lines.filter(({ way }) => way.length > 1).forEach(({ way, width }) => {
            context.lineWidth = width;
            planLine(context, way.map(point => this.getScreenPosition(point)));
            context.stroke();
        });
        context.restore();
    }

    private paintPlanSubtle(context: CanvasRenderingContext2D, { steps, cuePath }: PlanMarks): void {
        if (cuePath.length > 1) {
            context.setLineDash([2, 4]);
            context.lineWidth = 1.2;
            context.strokeStyle = 'rgba(255, 255, 255, 0.45)';
            planLine(context, cuePath.map(point => this.getScreenPosition(point)));
            context.stroke();
            context.setLineDash([]);
        }
        // the first one last, over the others
        [...steps].reverse().forEach(step => {
            const first = step === steps[0];
            const ball = this.getScreenPosition(step.ball);
            const radius = this.getScreenSize(step.ball.radius);
            context.globalAlpha = first ? 1 : PLAN_NEXT_ALPHA;
            if (step.cueWay.length > 1) {
                context.setLineDash([2, 4]);
                context.lineWidth = 1.2;
                context.strokeStyle = 'rgba(255, 255, 255, 0.6)';
                planLine(context, this.wayOnScreen(step.cueWay, radius * 1.2));
                context.stroke();
                context.setLineDash([]);
            }
            context.strokeStyle = first ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 255, 255, 0.7)';
            context.lineWidth = first ? 2.4 : 1.3;
            step.ways.forEach(way => {
                planLine(context, this.wayOnScreen(way, radius * 1.2));
                context.stroke();
            });
            if (first) {
                context.beginPath();
                context.arc(ball.x, ball.y, radius * 1.35, 0, 2 * Math.PI);
                context.strokeStyle = PLAN_YELLOW;
                context.lineWidth = 2;
                context.stroke();
            }
            if (step.cueBallAt) {
                const at = this.getScreenPosition(step.cueBallAt);
                context.setLineDash([3, 3]);
                context.beginPath();
                context.arc(at.x, at.y, radius, 0, 2 * Math.PI);
                context.strokeStyle = 'rgba(255, 255, 255, 0.75)';
                context.lineWidth = 1.2;
                context.stroke();
                context.setLineDash([]);
            }
            if (first) {
                planBadge(context, { x: ball.x + radius * 1.9, y: ball.y - radius * 1.9 }, String(step.number), 10, PLAN_YELLOW, null, '#1a1a1a', '800 13px system-ui, sans-serif');
            } else {
                context.globalAlpha = 0.8;
                planBadge(context, { x: ball.x + radius * 1.5, y: ball.y - radius * 1.5 }, String(step.number), 7, 'rgba(20, 22, 25, 0.8)', 'rgba(255, 255, 255, 0.8)', '#fff', '600 10px system-ui, sans-serif');
            }
        });
    }

    /** The way on the screen, its start the gap away from the centre of the ball */
    private wayOnScreen(way: XY[], gap: number): XY[] {
        const [start, next, ...rest] = way.map(point => this.getScreenPosition(point));
        return distance(start, next) > gap ? [towards(start, next, gap), next, ...rest] : [start, next, ...rest];
    }

    private paintPlanTelestrator(context: CanvasRenderingContext2D, { steps, cuePath }: PlanMarks): void {
        const geometry = this.getGeometry();
        context.shadowColor = 'rgba(255, 200, 40, 0.85)';
        context.shadowBlur = 8;
        context.lineCap = 'round';
        context.lineJoin = 'round';
        context.strokeStyle = PLAN_YELLOW;
        context.fillStyle = PLAN_YELLOW;
        if (cuePath.length > 1) {
            const path = cuePath.map(point => this.getScreenPosition(point));
            // the path stops before the cross of the place of the cue ball
            path[path.length - 1] = towards(path[path.length - 1], path[path.length - 2], this.getScreenSize(2.2));
            context.setLineDash([9, 7]);
            context.lineWidth = 3;
            planLine(context, path);
            context.stroke();
            context.setLineDash([]);
            arrowHead(context, path[path.length - 2], path[path.length - 1], 11);
        }
        // the first one last, over the others
        [...steps].reverse().forEach(step => {
            const first = step === steps[0];
            const ball = this.getScreenPosition(step.ball);
            const radius = this.getScreenSize(step.ball.radius);
            context.globalAlpha = first ? 1 : PLAN_NEXT_ALPHA;
            if (step.cueWay.length > 1) {
                context.setLineDash([9, 7]);
                context.lineWidth = first ? 2.5 : 1.5;
                planLine(context, this.wayOnScreen(step.cueWay, radius * 1.4));
                context.stroke();
                context.setLineDash([]);
            }
            step.ways.forEach(way => {
                const points = this.wayOnScreen(way, radius * 1.6);
                context.lineWidth = first ? 4.5 : 2.5;
                context.beginPath();
                context.moveTo(points[0].x, points[0].y);
                let middle = points[0];
                for (let index = 1; index < points.length; index++) {
                    // a little bow, as drawn by hand; less off the cushions, where the angle tells the shot
                    const [from, to] = [points[index - 1], points[index]];
                    const across = normalize({ x: -(to.y - from.y), y: to.x - from.x }, (points.length > 2 ? 0.015 : 0.06) * distance(from, to));
                    middle = { x: (from.x + to.x) / 2 + across.x, y: (from.y + to.y) / 2 + across.y };
                    context.quadraticCurveTo(middle.x, middle.y, to.x, to.y);
                }
                context.stroke();
                arrowHead(context, middle, points[points.length - 1], first ? 14 : 10);
            });
            if (first) {
                context.lineWidth = 3;
                context.beginPath();
                context.arc(ball.x, ball.y, radius * 1.5, 0, 2 * Math.PI);
                context.stroke();
            }
            if (step.cueBallAt) {
                const at = this.getScreenPosition(step.cueBallAt);
                const size = radius * 1.3;
                context.lineWidth = first ? 3 : 2;
                context.beginPath();
                context.moveTo(at.x - size, at.y - size);
                context.lineTo(at.x + size, at.y + size);
                context.moveTo(at.x + size, at.y - size);
                context.lineTo(at.x - size, at.y + size);
                context.stroke();
            }
        });
        context.shadowBlur = 0;
        [...steps].reverse().forEach(step => {
            const first = step === steps[0];
            context.globalAlpha = first ? 1 : 0.75;
            const ball = this.getScreenPosition(step.ball);
            const radius = this.getScreenSize(step.ball.radius);
            // beside the line to the pocket, on its upper side (straight up without a pocket)
            const pocket = step.pocket !== null ? geometry.pockets[step.pocket] : undefined;
            let side = { x: 0, y: -1 };
            if (pocket) {
                const pocketPosition = this.getScreenPosition(pocket);
                side = normalize({ x: -(pocketPosition.y - ball.y), y: pocketPosition.x - ball.x }, 1);
                if (side.y > 0) {
                    side = { x: -side.x, y: -side.y };
                }
            }
            planBadge(context, { x: ball.x + side.x * radius * 3.2, y: ball.y + side.y * radius * 3.2 }, String(step.number), first ? 14 : 9, PLAN_YELLOW, null, '#1a1a1a', first ? '900 19px system-ui, sans-serif' : '800 12px system-ui, sans-serif');
        });
    }

    /**
     * Table x grows up the screen, table y to the right; the table starts getMargin() units from the canvas edges.
     */
    getScreenPosition(tablePosition: XY): XY {
        const scale = this.getScale();
        const margin = this.getMargin();
        const screenX = (tablePosition.y + margin) * scale;
        const screenY = (this.getGeometry().width + margin - tablePosition.x) * scale;
        return { x: screenX, y: screenY };
    }

    getScreenSize(tableSize: number): number {
        return tableSize * this.getScale();
    }

    getTablePosition(screenPosition: XY): XY {
        const scale = this.getScale();
        const margin = this.getMargin();
        const tableX = this.getGeometry().width + margin - screenPosition.y / scale;
        const tableY = screenPosition.x / scale - margin;
        return { x: tableX, y: tableY };
    }

    getTableSize(screenSize: number): number {
        return screenSize / this.getScale();
    }
}

/** The path through the points (screen) */
function planLine(context: CanvasRenderingContext2D, points: XY[]): void {
    context.beginPath();
    points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
}

/** The point the distance from `from` towards `to` (screen) */
function towards(from: XY, to: XY, distanceFrom: number): XY {
    const direction = normalize({ x: to.x - from.x, y: to.y - from.y }, distanceFrom);
    return { x: from.x + direction.x, y: from.y + direction.y };
}

function arrowHead(context: CanvasRenderingContext2D, from: XY, to: XY, size: number): void {
    const direction = angle({ x: to.x - from.x, y: to.y - from.y });
    context.beginPath();
    context.moveTo(to.x, to.y);
    context.lineTo(to.x - size * Math.cos(direction - 0.45), to.y - size * Math.sin(direction - 0.45));
    context.lineTo(to.x - size * Math.cos(direction + 0.45), to.y - size * Math.sin(direction + 0.45));
    context.closePath();
    context.fill();
}

/** The number of a step of the plan in a circle */
function planBadge(context: CanvasRenderingContext2D, at: XY, text: string, radius: number, fill: string, stroke: string | null, color: string, font: string): void {
    context.beginPath();
    context.arc(at.x, at.y, radius, 0, 2 * Math.PI);
    context.fillStyle = fill;
    context.fill();
    if (stroke) {
        context.strokeStyle = stroke;
        context.lineWidth = 1;
        context.stroke();
    }
    context.fillStyle = color;
    context.font = font;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, at.x, at.y + 0.5);
}
