import { apply, randomOrientation, roll, spin } from './BallOrientation';
import type { Mat3 } from './BallOrientation';
import { Point } from './Point';
import type { ResourceLoader } from './ResourceLoader';
import type { BallType, SnookrBall } from './SnookrBall';
import { SnookrBallPainter } from './snookrBallPainter';
import type { BallLook } from './snookrBallPainter';
import type { SnookrBallSet } from './SnookrBallSet';
import type { SnookrTable } from './SnookrTable';
import { renderTableArtwork, TABLE_ARTWORK_CLOTH_RGB, TABLE_ARTWORK_MARGIN } from './SnookrTableArtwork';
import type { SnookrTablePot } from './SnookrTablePot';
import { getTableSpots } from './snookrTableSize';
import { Vector } from './Vector';

const BALL_STROKE_WIDTH = 0.3;
const BALL_STROKE_OFFSET = 0;

/** The called ball and pocket (SnookrRenderer.paintCall) */
const CALL_COLOR = '#f2c14e';
const CALL_HINT_COLOR = 'rgba(242, 193, 78, 0.45)';

type PaintedBallType = Exclude<BallType, 'cushion' | 'pool'>;

export type BallLookProvider = (ball: SnookrBall) => BallLook | null;

/** What is called for the shot and what can be picked (SnookrRenderer.paintCall) */
export interface CallMarks {
    ball: SnookrBall | null;
    pocket: number | null;
    /** The pockets to pick from */
    pocketHints: number[];
    /** The called rails, in order (bank pool) */
    rails: [Point, Point][];
    /** The rails to pick from */
    railHints: [Point, Point][];
}

const BALL_COLORS: Record<PaintedBallType, string> = {
    white: '#f2eee3',
    red: '#c4122f',
    yellow: '#f2c00f',
    green: '#0b7a3e',
    brown: '#6e3b1c',
    blue: '#1b4fb8',
    pink: '#f27fa6',
    black: '#151515',
};

/**
 * Color of the cloth reflected at the bottom of the balls (r, g, b).
 */
const CLOTH_REFLECTION_RGB = TABLE_ARTWORK_CLOTH_RGB.join(', ');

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

/**
 * Sliding ball: the final speed of a ball with spin is v + forwardSpin (forwardSpin is fully transferred to the speed
 * by SnookrPhysics.slowDown). For a sphere v_final = 5/7·v + 2/7·ωr, so ωr = v + 3.5·forwardSpin.
 */
const FORWARD_SPIN_SURFACE_RATIO = 3.5;

/**
 * Side spin (SnookrBall.sideSpin, max ~0.8 for the hardest shot) to rotation angle per physics frame.
 */
const SIDE_SPIN_ANGLE_RATIO = 0.5;

const POTTING_ANIMATION_DURATION = 380;

interface BallRenderState {
    orientation: Mat3;
    lastPosition: Point;
    lastSpeed: Vector;
    lastPotted: boolean;
}

interface PottingAnimation {
    from: Point;
    pot: SnookrTablePot;
    speed: Vector;
    startTime: number;
    lastScreenPosition?: Point;
}

export class SnookrRenderer {
    private resourceLoader: ResourceLoader | null = null;
    private readonly ballStates = new Map<SnookrBall, BallRenderState>();
    private readonly pottingAnimations = new Map<SnookrBall, PottingAnimation>();
    private animationFrameRequested = false;
    private repaintCallback: () => void = () => undefined;
    private table: SnookrTable | null = null;
    private containerElement: HTMLElement | null = null;
    canvasElement: HTMLCanvasElement | null = null;
    private context: CanvasRenderingContext2D | null = null;
    private backgroundImageElement: HTMLImageElement | null = null;
    private cueElement: HTMLImageElement | null = null;
    private tableArtworkTimer = 0;
    private tableArtworkRequest = 0;
    private tableArtworkUrl: string | null = null;
    private ballLook: BallLookProvider | null = null;
    private readonly ballPainter = new SnookrBallPainter(CLOTH_REFLECTION_RGB);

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

    /**
     * How the balls of the game look (e.g. pool balls with numbers); the balls it gives no look for (and all the
     * balls without a provider) are drawn as snooker balls.
     */
    setBallLook(provider: BallLookProvider | null): this {
        this.ballLook = provider;
        return this;
    }

    private getBallState(ball: SnookrBall): BallRenderState {
        let state = this.ballStates.get(ball);
        if (!state) {
            state = {
                orientation: randomOrientation(),
                lastPosition: ball.getPosition(),
                lastSpeed: ball.getSpeed().clone(),
                lastPotted: ball.isPotted(),
            };
            this.ballStates.set(ball, state);
        }
        return state;
    }

    /**
     * Stores the current positions without rotating the balls (balls may have been moved without rolling:
     * re-spotted, undo, cue ball in hand).
     */
    startShot(ballSet: SnookrBallSet): void {
        ballSet.forEach((ball) => {
            const state = this.getBallState(ball);
            state.lastPosition = ball.getPosition();
            state.lastSpeed = ball.getSpeed().clone();
            state.lastPotted = ball.isPotted();
        });
    }

    /**
     * Updates the ball orientations after one physics frame (SnookrPhysics.recalculatePositions)
     * and starts potting animations of the balls potted in this frame.
     */
    advanceFrame(ballSet: SnookrBallSet): void {
        if (!this.isMounted() || !this.table) {
            return;
        }

        ballSet.forEach((ball) => {
            const state = this.getBallState(ball);

            if (ball.isPotted()) {
                if (!state.lastPotted) {
                    this.startPottingAnimation(ball, state);
                }
            } else if (!state.lastPotted) {
                const radius = this.getScreenSize(ball.getBallRadius());
                const displacement = this.getScreenVector(state.lastPosition.createVectorTo(ball.getPosition()));
                const slip = this.getScreenVector(ball.getForwardSpin().clone().scale(FORWARD_SPIN_SURFACE_RATIO));
                state.orientation = roll(state.orientation, displacement.getX() + slip.getX(), displacement.getY() + slip.getY(), radius);
                state.orientation = spin(state.orientation, -ball.getSideSpin() * SIDE_SPIN_ANGLE_RATIO);
            }

            state.lastPosition = ball.getPosition();
            state.lastSpeed = ball.getSpeed().clone();
            state.lastPotted = ball.isPotted();
        });
    }

    private startPottingAnimation(ball: SnookrBall, state: BallRenderState): void {
        const position = ball.getPosition();
        const pots = this.getTable().getTablePots().getPots();
        if (!pots.length) {
            return;
        }
        const pot = pots.reduce((nearest, candidate) => candidate.getCenter().getDistance(position) < nearest.getCenter().getDistance(position) ? candidate : nearest);

        this.pottingAnimations.set(ball, {
            from: position,
            pot,
            speed: state.lastSpeed.clone(),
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
    private getScreenVector(tableVector: Vector): Vector {
        const scale = this.getScale();
        return Vector.create(tableVector.getY() * scale, -tableVector.getX() * scale);
    }

    setTable(table: SnookrTable): void {
        this.table = table;
    }

    setResourceLoader(resourceLoader: ResourceLoader | null): this {
        this.resourceLoader = resourceLoader;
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

    private getTable(): SnookrTable {
        if (!this.table) {
            throw new Error('Table is not set');
        }
        return this.table;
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
     * Margin around the table (table units) for the frame of the table artwork. Games with their own background
     * image draw only the table itself.
     */
    private getMargin(): number {
        return this.getCachedResource('table-background') ? 0 : TABLE_ARTWORK_MARGIN;
    }

    private getViewLength(): number {
        return this.getTable().getTableLength() + 2 * this.getMargin();
    }

    private getViewWidth(): number {
        return this.getTable().getTableWidth() + 2 * this.getMargin();
    }

    /**
     * Screen pixels per table unit.
     */
    private getScale(): number {
        return this.getCanvas().width / this.getViewLength();
    }

    invalidateCanvasSize(): void {
        if (!this.table || !this.containerElement || !this.canvasElement || !this.backgroundImageElement || !this.cueElement) {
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

        const tableBackground = this.getCachedResource('table-background');
        if (tableBackground) {
            this.backgroundImageElement.src = tableBackground.src;
        } else {
            this.scheduleTableArtwork();
        }

        this.cueElement.setAttribute('width', this.getScreenSize(this.table.getTableLength() * 0.4).toFixed(0));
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

        const table = this.getTable();
        const spots = getTableSpots(table.getTableWidth(), table.getTableLength());
        const pixelRatio = window.devicePixelRatio || 1;
        const widthPx = Math.round(this.canvasElement.width * pixelRatio);
        const heightPx = Math.round(this.canvasElement.height * pixelRatio);
        const artwork = renderTableArtwork({
            width: table.getTableWidth(),
            length: table.getTableLength(),
            boundaryPoints: table.getTableBoundary().getBoundaryPoints(),
            pots: table.getTablePots().getPots(),
            dCenter: table.getDCenter(),
            dRadius: table.getDRadius(),
            // blue, pink and black (green-brown-yellow are on the baulk line)
            spots: table.getSpots() ?? [spots.blueY, spots.pinkY, spots.blackY].map(y => Point.create(spots.centerX, y)),
            pool: table.getPoolLayout(),
        }, widthPx, heightPx, widthPx / this.getViewLength());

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

    private getCachedResource(resourceName: string): HTMLImageElement | null {
        if (!this.resourceLoader) {
            return null;
        }
        try {
            return this.resourceLoader.getCachedResource(resourceName);
        } catch {
            return null;
        }
    }

    paintCanvas(ballSet: SnookrBallSet, cueBall: SnookrBall, ghostScreenPosition: Point | null, shooting: boolean, settingCueBall: boolean, screenCueBallOffset: Vector, mouseOnCueBall: boolean): void {
        if (!this.isMounted()) {
            return;
        }

        const canvas = this.getCanvas();
        this.getContext().clearRect(0, 0, canvas.width, canvas.height);

        this.paintPottingAnimations();

        ballSet.forEach((ball) => {
            if (ball.isPotted()) {
                return;
            }
            const position = this.getScreenPosition(ball.getPosition());
            const offset = ball.getBallType() === 'white' ? screenCueBallOffset : Vector.create();
            this.paintBallShadow(position.getX() + offset.getX(), position.getY() + offset.getY(), this.getScreenSize(ball.getBallRadius()));
        });

        ballSet.forEach((ball) => {
            if (ball.isPotted()) {
                return;
            }

            if (ball.getBallType() === 'white') {
                this.paintBall(ball, screenCueBallOffset);
                if (settingCueBall) {
                    this.paintCueBallDragArrows(ball, screenCueBallOffset, mouseOnCueBall);
                }
            } else {
                this.paintBall(ball, Vector.create());
            }
        });

        if (ghostScreenPosition && !mouseOnCueBall && shooting) {
            this.paintGhost(cueBall, ghostScreenPosition);
        }

        canvas.style.cursor = (settingCueBall && mouseOnCueBall) ? 'move' : 'default';
    }

    paintCue(cueBall: SnookrBall, shooting: boolean, isDraggingCueBall: boolean, settingCueBall: boolean, mouseOnCueBall: boolean, ghostScreenPosition: Point | null, cueScreenDistance: number): void {
        if (!this.isMounted() || !this.cueElement) {
            return;
        }

        this.cueElement.setAttribute('style', this.computeCueStyle(cueBall, shooting, isDraggingCueBall, settingCueBall, mouseOnCueBall, ghostScreenPosition, cueScreenDistance));
    }

    computeCueStyle(cueBall: SnookrBall, shooting: boolean, isDraggingCueBall: boolean, settingCueBall: boolean, mouseOnCueBall: boolean, ghostScreenPosition: Point | null, cueScreenDistance: number): string {
        if (!shooting || isDraggingCueBall || (settingCueBall && mouseOnCueBall) || !ghostScreenPosition || !this.cueElement) {
            return 'display: none';
        }

        const cueBallScreenRadius = this.getScreenSize(cueBall.getBallRadius());
        const cueTipScreenPosition = this.getScreenPosition(cueBall.getPosition());
        const ghostTablePosition = this.getTablePosition(ghostScreenPosition);

        const top = cueTipScreenPosition.getY() - this.cueElement.offsetHeight / 2;
        const left = cueTipScreenPosition.getX() + cueScreenDistance + cueBallScreenRadius;
        const transformOriginX = -(cueBallScreenRadius + cueScreenDistance);
        const rotateAngle = 90 + cueBall.getPosition().createVectorTo(ghostTablePosition).getAngle() * 180 / Math.PI;
        return `display: block; top: ${top}px; left: ${left}px; transform-origin: ${transformOriginX}px 50%; transform: rotate(${rotateAngle}deg)`;
    }

    paintBall(ball: SnookrBall, screenBallOffset: Vector): void {
        if (!this.isMounted()) {
            return;
        }

        const screenBallPosition = this.getScreenPosition(ball.getPosition());
        this.drawBall(ball, screenBallPosition.getX() + screenBallOffset.getX(), screenBallPosition.getY() + screenBallOffset.getY(), this.getScreenSize(ball.getBallRadius()));
    }

    /**
     * Draws the ball (TV style), centered at (cx, cy) with radius r (screen units): base color, rotation marks
     * (dots on the cue ball, a small faint print on the other balls), then shading and highlights on top.
     */
    private drawBall(ball: SnookrBall, cx: number, cy: number, r: number): void {
        const context = this.getContext();
        const type = ball.getBallType();
        const orientation = this.getBallState(ball).orientation;
        const look = this.ballLook?.(ball);
        if (look) {
            this.ballPainter.paint(context, cx, cy, r, orientation, look);
            return;
        }

        context.save();
        SnookrRenderer.fillCircle(context, cx, cy, r, BALL_COLORS[type as PaintedBallType] ?? BALL_COLORS.white);
        if (type === 'white') {
            this.drawBallMarks(cx, cy, r, orientation, CUE_BALL_MARK_COLOR);
        } else {
            this.drawBallLogo(cx, cy, r, orientation, type === 'yellow' || type === 'pink' ? LOGO_DARK_COLOR : LOGO_LIGHT_COLOR);
        }
        SnookrRenderer.shadeBall(context, cx, cy, r);
        context.restore();
    }

    /**
     * Soft contact shadow on the cloth; painted for all balls before the balls themselves.
     */
    private paintBallShadow(cx: number, cy: number, r: number): void {
        const context = this.getContext();
        SnookrRenderer.fillSoftCircle(context, cx + 0.2 * r, cy + 0.3 * r, 1.4 * r, [[0, 'rgba(0, 0, 0, 0.35)'], [0.7, 'rgba(0, 0, 0, 0.15)'], [1, 'rgba(0, 0, 0, 0)']]);
        SnookrRenderer.fillSoftCircle(context, cx + 0.05 * r, cy + 0.1 * r, 1.05 * r, [[0, 'rgba(0, 0, 0, 0.7)'], [0.85, 'rgba(0, 0, 0, 0.45)'], [1, 'rgba(0, 0, 0, 0)']]);
    }

    /**
     * TV style shading: darker edge, reflection of the cloth from below, elongated highlight of the lamps above
     * the table and a small sharp highlight.
     */
    private static shadeBall(context: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
        const shade = context.createRadialGradient(cx - 0.25 * r, cy - 0.35 * r, 0, cx - 0.05 * r, cy - 0.05 * r, 1.12 * r);
        shade.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
        shade.addColorStop(0.3, 'rgba(255, 255, 255, 0.05)');
        shade.addColorStop(0.55, 'rgba(0, 0, 0, 0.05)');
        shade.addColorStop(0.85, 'rgba(0, 0, 0, 0.38)');
        shade.addColorStop(1, 'rgba(0, 0, 0, 0.78)');
        SnookrRenderer.fillCircle(context, cx, cy, r, shade);

        const bounce = context.createRadialGradient(cx + 0.3 * r, cy + 0.62 * r, 0, cx + 0.3 * r, cy + 0.62 * r, 0.75 * r);
        bounce.addColorStop(0, `rgba(${CLOTH_REFLECTION_RGB}, 0.45)`);
        bounce.addColorStop(1, `rgba(${CLOTH_REFLECTION_RGB}, 0)`);
        SnookrRenderer.fillCircle(context, cx, cy, r, bounce);

        context.save();
        context.translate(cx - 0.15 * r, cy - 0.5 * r);
        context.rotate(-0.15);
        context.scale(1, 0.38);
        const highlight = context.createRadialGradient(0, 0, 0, 0, 0, 0.42 * r);
        highlight.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        highlight.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
        highlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
        SnookrRenderer.fillCircle(context, 0, 0, 0.42 * r, highlight);
        context.restore();

        SnookrRenderer.fillCircle(context, cx - 0.3 * r, cy - 0.5 * r, Math.max(0.6, 0.07 * r), 'rgba(255, 255, 255, 0.95)');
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
        SnookrRenderer.fillCircle(context, cx, cy, r, gradient);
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

        this.pottingAnimations.forEach((animation, ball) => {
            // The animation is finished even if the ball was already re-spotted (e.g. the cue ball is put back
            // as soon as all the balls stop)
            const progress = (now - animation.startTime) / POTTING_ANIMATION_DURATION;
            if (progress >= 1) {
                this.pottingAnimations.delete(ball);
                return;
            }

            const potCenter = this.getScreenPosition(animation.pot.getCenter());
            const potRadius = this.getScreenSize(animation.pot.getRadius());
            const ballRadius = this.getScreenSize(ball.getBallRadius());
            const from = this.getScreenPosition(animation.from);
            const speed = this.getScreenVector(animation.speed);
            const direction = speed.getLength() ? speed.clone().normalize() : from.createVectorTo(potCenter).normalize();

            // Target slightly behind the center of the pocket, in the direction the ball was moving
            const target = potCenter.translate(direction, potRadius * 0.3);
            const eased = 1 - (1 - progress) ** 3;
            const x = from.getX() + (target.getX() - from.getX()) * eased;
            const y = from.getY() + (target.getY() - from.getY()) * eased;
            const r = ballRadius * (1 - 0.35 * progress);

            // Keeps rolling while falling in
            const state = this.getBallState(ball);
            const last = animation.lastScreenPosition ?? from;
            state.orientation = roll(state.orientation, x - last.getX(), y - last.getY(), r);
            animation.lastScreenPosition = Point.create(x, y);

            context.save();
            context.beginPath();
            context.arc(potCenter.getX(), potCenter.getY(), potRadius + 2 * ballRadius * (1 - progress), 0, 2 * Math.PI);
            context.clip();
            context.globalAlpha = progress < 0.7 ? 1 : (1 - progress) / 0.3;
            this.drawBall(ball, x, y, r);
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

    paintCueBallDragArrows(ball: SnookrBall, screenBallOffset: Vector, isPointerOnCueBall: boolean): void {
        if (!this.isMounted()) {
            return;
        }

        const context = this.getContext();
        const screenBallPosition = this.getScreenPosition(ball.getPosition()).translate(screenBallOffset);
        const screenBallRadius = this.getScreenSize(ball.getBallRadius());

        context.beginPath();
        context.moveTo(screenBallPosition.getX(), screenBallPosition.getY());

        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY() + screenBallRadius * 0.6);
        context.lineTo(screenBallPosition.getX() + screenBallRadius * 0.2, screenBallPosition.getY() + screenBallRadius * 0.4);
        context.lineTo(screenBallPosition.getX() - screenBallRadius * 0.2, screenBallPosition.getY() + screenBallRadius * 0.4);
        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY() + screenBallRadius * 0.6);
        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY());

        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY() - screenBallRadius * 0.6);
        context.lineTo(screenBallPosition.getX() + screenBallRadius * 0.2, screenBallPosition.getY() - screenBallRadius * 0.4);
        context.lineTo(screenBallPosition.getX() - screenBallRadius * 0.2, screenBallPosition.getY() - screenBallRadius * 0.4);
        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY() - screenBallRadius * 0.6);
        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY());

        context.lineTo(screenBallPosition.getX() + screenBallRadius * 0.6, screenBallPosition.getY());
        context.lineTo(screenBallPosition.getX() + screenBallRadius * 0.4, screenBallPosition.getY() + screenBallRadius * 0.2);
        context.lineTo(screenBallPosition.getX() + screenBallRadius * 0.4, screenBallPosition.getY() - screenBallRadius * 0.2);
        context.lineTo(screenBallPosition.getX() + screenBallRadius * 0.6, screenBallPosition.getY());
        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY());

        context.lineTo(screenBallPosition.getX() - screenBallRadius * 0.6, screenBallPosition.getY());
        context.lineTo(screenBallPosition.getX() - screenBallRadius * 0.4, screenBallPosition.getY() + screenBallRadius * 0.2);
        context.lineTo(screenBallPosition.getX() - screenBallRadius * 0.4, screenBallPosition.getY() - screenBallRadius * 0.2);
        context.lineTo(screenBallPosition.getX() - screenBallRadius * 0.6, screenBallPosition.getY());
        context.lineTo(screenBallPosition.getX(), screenBallPosition.getY());

        context.strokeStyle = isPointerOnCueBall ? '#aaa' : '#666';
        context.lineWidth = 2;
        context.stroke();
    }

    paintGhost(cueBall: SnookrBall, screenGhostPosition: Point): void {
        if (!this.isMounted()) {
            return;
        }

        const context = this.getContext();
        const screenGhostRadius = this.getScreenSize(cueBall.getBallRadius());

        context.beginPath();
        context.arc(screenGhostPosition.getX(), screenGhostPosition.getY(), screenGhostRadius + BALL_STROKE_OFFSET, 0, 2 * Math.PI, false);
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
        const ring = (center: Point, radius: number, color: string, width: number): void => {
            const position = this.getScreenPosition(center);
            context.beginPath();
            context.arc(position.getX(), position.getY(), this.getScreenSize(radius), 0, 2 * Math.PI, false);
            context.strokeStyle = color;
            context.lineWidth = width;
            context.stroke();
        };

        this.getTable().getTablePots().getPots().forEach((pot, index) => {
            if (index === pocket) {
                ring(pot.getCenter(), pot.getRadius(), CALL_COLOR, 3);
            } else if (pocketHints.includes(index)) {
                ring(pot.getCenter(), pot.getRadius(), CALL_HINT_COLOR, 1.5);
            }
        });
        if (ball && !ball.isPotted()) {
            ring(ball.getPosition(), ball.getBallRadius() * 1.35, CALL_COLOR, 2.5);
        }

        const line = ([from, to]: [Point, Point], color: string, width: number): void => {
            const start = this.getScreenPosition(from);
            const end = this.getScreenPosition(to);
            context.beginPath();
            context.moveTo(start.getX(), start.getY());
            context.lineTo(end.getX(), end.getY());
            context.strokeStyle = color;
            context.lineWidth = width;
            context.lineCap = 'round';
            context.stroke();
        };
        railHints.forEach(hint => line(hint, CALL_HINT_COLOR, 2));
        rails.forEach(rail => line(rail, CALL_COLOR, 4));
        // the order of the rails, drawn on the cushion by the middle of each rail (not over the balls)
        const tableCenter = this.getScreenPosition(Point.create(this.getTable().getTableWidth() / 2, this.getTable().getTableLength() / 2));
        rails.forEach(([from, to], index) => {
            const middle = this.getScreenPosition(Point.create((from.getX() + to.getX()) / 2, (from.getY() + to.getY()) / 2));
            const outward = Vector.create(middle.getX() - tableCenter.getX(), middle.getY() - tableCenter.getY()).normalize(this.getScreenSize(1.3));
            const at = middle.translate(outward);
            context.beginPath();
            context.arc(at.getX(), at.getY(), this.getScreenSize(1.1), 0, 2 * Math.PI, false);
            context.fillStyle = CALL_COLOR;
            context.fill();
            context.fillStyle = '#1a1a1a';
            context.font = `bold ${Math.round(this.getScreenSize(1.4))}px system-ui, sans-serif`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(String(index + 1), at.getX(), at.getY() + 1);
        });
    }

    /**
     * Table x grows up the screen, table y to the right; the table starts getMargin() units from the canvas edges.
     */
    getScreenPosition(tablePosition: Point): Point {
        const scale = this.getScale();
        const margin = this.getMargin();
        const screenX = (tablePosition.getY() + margin) * scale;
        const screenY = (this.getTable().getTableWidth() + margin - tablePosition.getX()) * scale;
        return Point.create(screenX, screenY);
    }

    getScreenSize(tableSize: number): number {
        return tableSize * this.getScale();
    }

    getTablePosition(screenPosition: Point): Point {
        const scale = this.getScale();
        const margin = this.getMargin();
        const tableX = this.getTable().getTableWidth() + margin - screenPosition.getY() / scale;
        const tableY = screenPosition.getX() / scale - margin;
        return Point.create(tableX, tableY);
    }

    getTableSize(screenSize: number): number {
        return screenSize / this.getScale();
    }
}
