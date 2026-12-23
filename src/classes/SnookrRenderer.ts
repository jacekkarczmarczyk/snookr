import { TableRenderer } from '../drawing';
import type { BallAppearance, BallLook, CallMarks as DrawnCallMarks, MovingBall, PlanMarks, PlanStyle, TableAppearance, TableGeometry, XY } from '../drawing';
import { Point } from './Point';
import type { ResourceLoader } from './ResourceLoader';
import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import type { SnookrTable } from './SnookrTable';
import { getTableSpots } from './snookrTableSize';
import type { Vector } from './Vector';

/**
 * Sliding ball: the final speed of a ball with spin is v + forwardSpin (forwardSpin is fully transferred to the speed
 * by SnookrPhysics.slowDown). For a sphere v_final = 5/7·v + 2/7·ωr, so ωr = v + 3.5·forwardSpin.
 */
const FORWARD_SPIN_SURFACE_RATIO = 3.5;

/**
 * Side spin (SnookrBall.sideSpin, max ~0.8 for the hardest shot) to rotation angle per physics frame.
 */
const SIDE_SPIN_ANGLE_RATIO = 0.5;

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

/** The plan of a player drawn on the table (SnookrRenderer.paintPlan) */
export interface PlanOnTable {
    style: PlanStyle;
    steps: { number: number; ball: SnookrBall; pocket: number | null; pocketAt: Point | null; cueBallAt: Point | null }[];
    cuePath: Point[];
}

const toXY = (point: Point | Vector): XY => ({ x: point.getX(), y: point.getY() });

/**
 * The game side of the drawing module (src/drawing): gives it the table and the balls of the game as plain data,
 * decides what of the game is shown (the cue, the ghost ball, the arrows of the cue ball in hand) and turns its
 * screen positions back into Points.
 */
export class SnookrRenderer {
    readonly renderer = new TableRenderer();
    private table: SnookrTable | null = null;
    private resourceLoader: ResourceLoader | null = null;
    private ballLook: BallLookProvider | null = null;

    get canvasElement(): HTMLCanvasElement | null {
        return this.renderer.canvasElement;
    }

    isMounted(): boolean {
        return this.renderer.isMounted();
    }

    /**
     * Called when the renderer needs a repaint on its own (e.g. potting animation after all balls stopped).
     */
    setRepaintCallback(callback: () => void): this {
        this.renderer.setRepaintCallback(callback);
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

    /** How the table looks (SNKR-30) */
    setAppearance(appearance: TableAppearance): this {
        this.renderer.setAppearance(appearance);
        return this;
    }

    setTable(table: SnookrTable): void {
        this.table = table;
        this.updateTable();
    }

    setResourceLoader(resourceLoader: ResourceLoader | null): this {
        this.resourceLoader = resourceLoader;
        this.updateTable();
        return this;
    }

    mount(containerElement: HTMLElement, canvasElement: HTMLCanvasElement, backgroundImageElement: HTMLImageElement, cueElement: HTMLImageElement): this {
        this.renderer.mount(containerElement, canvasElement, backgroundImageElement, cueElement);
        return this;
    }

    invalidateCanvasSize(): void {
        this.renderer.invalidateCanvasSize();
    }

    /**
     * Stores the current positions without rotating the balls (balls may have been moved without rolling:
     * re-spotted, undo, cue ball in hand).
     */
    startShot(ballSet: SnookrBallSet): void {
        this.renderer.startShot(this.getMovingBalls(ballSet));
    }

    /**
     * Updates the ball orientations after one physics frame (SnookrPhysics.recalculatePositions)
     * and starts potting animations of the balls potted in this frame.
     */
    advanceFrame(ballSet: SnookrBallSet): void {
        this.renderer.advanceFrame(this.getMovingBalls(ballSet));
    }

    paintCanvas(ballSet: SnookrBallSet, cueBall: SnookrBall, ghostScreenPosition: Point | null, shooting: boolean, settingCueBall: boolean, screenCueBallOffset: Vector, mouseOnCueBall: boolean, ghostBlur = 0): void {
        if (!this.isMounted()) {
            return;
        }

        const balls = ballSet.map(ball => ball.getBallType() === 'white'
            ? { ...this.toBall(ball), offset: toXY(screenCueBallOffset), moveArrows: settingCueBall ? (mouseOnCueBall ? 'active' as const : 'idle' as const) : null }
            : this.toBall(ball));
        const ghost = ghostScreenPosition && !mouseOnCueBall && shooting ? { position: toXY(ghostScreenPosition), radius: cueBall.getBallRadius(), blur: ghostBlur } : null;
        this.renderer.paintCanvas(balls, ghost);

        this.canvasElement!.style.cursor = (settingCueBall && mouseOnCueBall) ? 'move' : 'default';
    }

    paintCue(cueBall: SnookrBall, shooting: boolean, isDraggingCueBall: boolean, settingCueBall: boolean, mouseOnCueBall: boolean, ghostScreenPosition: Point | null, cueScreenDistance: number): void {
        const shown = shooting && !isDraggingCueBall && !(settingCueBall && mouseOnCueBall) && ghostScreenPosition;
        this.renderer.paintCue(shown ? { ball: { ...toXY(cueBall.getPosition()), radius: cueBall.getBallRadius() }, aim: toXY(ghostScreenPosition), distance: cueScreenDistance } : null);
    }

    paintCall({ ball, pocket, pocketHints, rails, railHints }: CallMarks): void {
        const marks: DrawnCallMarks = {
            ball: ball && !ball.isPotted() ? { ...toXY(ball.getPosition()), radius: ball.getBallRadius() } : null,
            pocket,
            pocketHints,
            rails: rails.map(([from, to]) => [toXY(from), toXY(to)]),
            railHints: railHints.map(([from, to]) => [toXY(from), toXY(to)]),
        };
        this.renderer.paintCall(marks);
    }

    /**
     * The plan of a player; the steps of the balls potted already are left out.
     */
    paintPlan({ style, steps, cuePath }: PlanOnTable): void {
        const marks: PlanMarks = {
            style,
            steps: steps.filter(step => !step.ball.isPotted()).map(step => ({
                number: step.number,
                ball: { ...toXY(step.ball.getPosition()), radius: step.ball.getBallRadius() },
                pocket: step.pocket,
                pocketAt: step.pocketAt && toXY(step.pocketAt),
                cueBallAt: step.cueBallAt && toXY(step.cueBallAt),
            })),
            cuePath: cuePath.map(toXY),
        };
        this.renderer.paintPlan(marks);
    }

    getScreenPosition(tablePosition: Point): Point {
        const { x, y } = this.renderer.getScreenPosition(toXY(tablePosition));
        return Point.create(x, y);
    }

    getScreenSize(tableSize: number): number {
        return this.renderer.getScreenSize(tableSize);
    }

    getTablePosition(screenPosition: Point): Point {
        const { x, y } = this.renderer.getTablePosition(toXY(screenPosition));
        return Point.create(x, y);
    }

    getTableSize(screenSize: number): number {
        return this.renderer.getTableSize(screenSize);
    }

    private updateTable(): void {
        if (this.table) {
            this.renderer.setTable(SnookrRenderer.getGeometry(this.table), this.getCachedResource('table-background'));
        }
    }

    private static getGeometry(table: SnookrTable): TableGeometry {
        const spots = getTableSpots(table.getTableWidth(), table.getTableLength());
        const pool = table.getPoolLayout();
        return {
            width: table.getTableWidth(),
            length: table.getTableLength(),
            boundaryPoints: table.getTableBoundary().getBoundaryPoints().map(point => ({ x: point.getX(), y: point.getY(), d: point.getD() })),
            pockets: table.getTablePots().getPots().map(pot => ({ ...toXY(pot.getCenter()), radius: pot.getRadius() })),
            dCenter: toXY(table.getDCenter()),
            dRadius: table.getDRadius(),
            // blue, pink and black (green-brown-yellow are on the baulk line)
            spots: table.getSpots()?.map(toXY) ?? [spots.blueY, spots.pinkY, spots.blackY].map(y => ({ x: spots.centerX, y })),
            pool: pool && {
                x0: pool.x0,
                x1: pool.x1,
                y0: pool.y0,
                y1: pool.y1,
                footSpot: toXY(pool.footSpot),
                headSpot: toXY(pool.headSpot),
                centerSpot: toXY(pool.centerSpot),
                headStringY: pool.headStringY,
                baulkY: pool.baulkY,
            },
        };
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

    private toBall(ball: SnookrBall): MovingBall {
        return {
            id: ball,
            ...toXY(ball.getPosition()),
            radius: ball.getBallRadius(),
            look: this.getLook(ball),
            potted: ball.isPotted(),
            velocity: toXY(ball.getSpeed()),
            slip: toXY(ball.getForwardSpin().clone().scale(FORWARD_SPIN_SURFACE_RATIO)),
            spin: -ball.getSideSpin() * SIDE_SPIN_ANGLE_RATIO,
        };
    }

    private getMovingBalls(ballSet: SnookrBallSet): MovingBall[] {
        return ballSet.map(ball => this.toBall(ball));
    }

    private getLook(ball: SnookrBall): BallAppearance {
        const look = this.ballLook?.(ball);
        if (look) {
            return look;
        }
        const type = ball.getBallType();
        return type === 'pool' ? 'white' : type;
    }
}
