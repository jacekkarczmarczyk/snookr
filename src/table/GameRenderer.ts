import { TableRenderer } from '../drawing';
import type { BallAppearance, BallLook, CallMarks as DrawnCallMarks, MovingBall, PenMark, PlanMarks, TableAppearance, TableGeometry, ThoughtMarks, XY } from '../drawing';
import { Point } from '../math/Point';
import type { ResourceLoader } from './ResourceLoader';
import type { TableBall } from '../physics/TableBall';
import type { TableBallSet } from '../physics/TableBallSet';
import { getPhysicsTuning } from '../physics/realPhysics';
import type { GameTable } from './GameTable';
import { getTableSpots } from './tableSize';
import type { Vector } from '../math/Vector';

export type BallLookProvider = (ball: TableBall) => BallLook | null;

/** What is called for the shot and what can be picked (GameRenderer.paintCall) */
export interface CallMarks {
    ball: TableBall | null;
    /** The balls to be hit on the way */
    through?: TableBall[];
    pocket: number | null;
    /** The pockets to pick from */
    pocketHints: number[];
    /** The called rails, in order (bank pool) */
    rails: [Point, Point][];
    /** The rails to pick from */
    railHints: [Point, Point][];
}

/** The plan of a player drawn on the table (GameRenderer.paintPlan) */
export interface PlanOnTable {
    steps: {
        number: number;
        ball: TableBall;
        /** The ways of the object balls, the one to the pocket last, off the cushions and through the balls between (SNKR-151) */
        ways: Point[][];
        /** The balls the shot goes through before it (a combination, a carom) */
        through: TableBall[];
        cueBallAt: Point | null;
    }[];
}

/** A shot a player only thinks about (GameRenderer.paintThought, SNKR-164) */
export interface ThoughtOnTable extends Omit<ThoughtMarks, 'balls'> {
    balls: (Omit<ThoughtMarks['balls'][number], 'color'> & { ball: TableBall })[];
    /** When the cue came to stand at the shot (performance.now()) */
    since: number;
}

/** The cue ball in hand of a player without the mouse, carried over the table (SNKR-162) */
export interface HeldCueBall {
    /** Where it is seen */
    at: Point;
    /** The place on the cloth under it */
    under: Point;
    /** 0 on the cloth … 1 at the top */
    height: number;
}

const toXY = (point: Point | Vector): XY => ({ x: point.getX(), y: point.getY() });

/**
 * The game side of the drawing module (src/drawing): gives it the table and the balls of the game as plain data,
 * decides what of the game is shown (the cue, the ghost ball, the arrows of the cue ball in hand) and turns its
 * screen positions back into Points.
 */
export class GameRenderer {
    readonly renderer = new TableRenderer();
    private table: GameTable | null = null;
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

    setTable(table: GameTable): void {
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
    startShot(ballSet: TableBallSet): void {
        this.renderer.startShot(this.getMovingBalls(ballSet));
    }

    /**
     * Updates the ball orientations after one physics frame (Physics.recalculatePositions)
     * and starts potting animations of the balls potted in this frame.
     */
    advanceFrame(ballSet: TableBallSet): void {
        this.renderer.advanceFrame(this.getMovingBalls(ballSet));
    }

    /**
     * Slow motion (SNKR-239)
     *
     * @param part how much of the last step of the physics is seen, 0 … 1
     * @param slowdown how many times slower the balls fall into the pockets
     */
    showMotion(part: number, slowdown: number): void {
        this.renderer.showMotion(part, slowdown);
    }

    /** A ball falls into a pocket */
    isFalling(): boolean {
        return this.renderer.isFalling();
    }

    /** No ball falls any more: they lie on the table again */
    endFalling(): void {
        this.renderer.endFalling();
    }

    /**
     * @param ghostFaint the ghost ball of a player without the mouse (SNKR-159)
     * @param held the cue ball is seen there, not where it is
     */
    paintCanvas(ballSet: TableBallSet, cueBall: TableBall, ghostScreenPosition: Point | null, shooting: boolean, settingCueBall: boolean, screenCueBallOffset: Vector, mouseOnCueBall: boolean, ghostBlur = 0, ghostFaint = false, held: HeldCueBall | null = null): void {
        if (!this.isMounted()) {
            return;
        }

        const balls = ballSet.map(ball => held && ball === cueBall
            ? { ...this.toBall(ball), ...toXY(held.at), carried: { under: toXY(held.under), height: held.height } }
            : ball.getBallType() === 'white' ? { ...this.toBall(ball), offset: toXY(screenCueBallOffset), moveArrows: settingCueBall ? (mouseOnCueBall ? 'active' as const : 'idle' as const) : null }
            : this.toBall(ball));
        const ghost = ghostScreenPosition && !mouseOnCueBall && shooting ? { position: toXY(ghostScreenPosition), radius: cueBall.getBallRadius(), blur: ghostBlur, faint: ghostFaint } : null;
        this.renderer.paintCanvas(balls, ghost);

        this.canvasElement!.style.cursor = (settingCueBall && mouseOnCueBall) ? 'move' : 'default';
    }

    /** The hand that arranges the balls: over one it may take, with one, or pointing; after paintCanvas, which shows the usual pointer */
    showHand(hand: 'over' | 'holds' | 'points'): void {
        if (this.isMounted()) {
            this.canvasElement!.style.cursor = hand === 'holds' ? 'grabbing' : hand === 'points' ? 'pointer' : 'grab';
        }
    }

    /**
     * @param sideSpin −1 (left) … 1 (right): the cue stands where its tip hits the cue ball (SNKR-138), the aim stays
     * @param held the cue stands at the cue ball seen there
     */
    paintCue(cueBall: TableBall, shooting: boolean, isDraggingCueBall: boolean, settingCueBall: boolean, mouseOnCueBall: boolean, ghostScreenPosition: Point | null, cueScreenDistance: number, sideSpin = 0, held: HeldCueBall | null = null): void {
        const shown = shooting && !isDraggingCueBall && !(settingCueBall && mouseOnCueBall) && ghostScreenPosition;
        this.renderer.paintCue(shown ? { ball: { ...toXY(held?.at ?? cueBall.getPosition()), radius: cueBall.getBallRadius() }, aim: toXY(ghostScreenPosition), distance: cueScreenDistance, side: sideSpin * getPhysicsTuning().maxTipOffset } : null);
    }

    paintCall({ ball, through = [], pocket, pocketHints, rails, railHints }: CallMarks): void {
        const place = (each: TableBall): XY & { radius: number } => ({ ...toXY(each.getPosition()), radius: each.getBallRadius() });
        const marks: DrawnCallMarks = {
            ball: ball && !ball.isPotted() ? place(ball) : null,
            through: through.filter(each => !each.isPotted()).map(place),
            pocket,
            pocketHints,
            rails: rails.map(([from, to]) => [toXY(from), toXY(to)]),
            railHints: railHints.map(([from, to]) => [toXY(from), toXY(to)]),
        };
        this.renderer.paintCall(marks);
    }

    /** @param time performance.now(): the clock of the progress */
    paintWait(cueBall: TableBall, time: number): void {
        this.renderer.paintWait({ ...toXY(cueBall.getPosition()), radius: cueBall.getBallRadius() }, time);
    }

    /**
     * The plan of a player; the steps of the balls potted already are left out.
     */
    paintPlan({ steps }: PlanOnTable): void {
        const place = (ball: TableBall): XY & { radius: number } => ({ ...toXY(ball.getPosition()), radius: ball.getBallRadius() });
        const marks: PlanMarks = {
            steps: steps.filter(step => !step.ball.isPotted()).map(({ number, ball, ways, through, cueBallAt }) => ({
                number,
                ball: place(ball),
                ways: ways.map(way => way.map(toXY)),
                through: through.filter(each => !each.isPotted()).map(place),
                cueBallAt: cueBallAt && toXY(cueBallAt),
            })),
        };
        this.renderer.paintPlan(marks);
    }

    /** @param time performance.now(): the clock of the marks */
    paintPen(marks: readonly PenMark[], time: number): void {
        this.renderer.paintPen(marks, time);
    }

    /** @param time performance.now(): the balls of the thought go with it */
    paintThought({ balls, since, ...marks }: ThoughtOnTable, time: number): void {
        this.renderer.paintThought({ ...marks, balls: balls.map(({ ball, ...way }) => ({ ...way, look: this.getLook(ball) })) }, time - since);
    }

    /** Where the mouse is in the screen coordinates of the table: from the corner of its canvas, not of the window */
    getPointer({ clientX, clientY }: Pick<MouseEvent, 'clientX' | 'clientY'>): Point {
        const { left, top } = this.canvasElement!.getBoundingClientRect();
        return Point.create(clientX - left, clientY - top);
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
            this.renderer.setTable(GameRenderer.getGeometry(this.table), this.getCachedResource('table-background'));
        }
    }

    private static getGeometry(table: GameTable): TableGeometry {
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
                breakBox: pool.breakBox,
                breakEnds: pool.breakEnds,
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

    private toBall(ball: TableBall): MovingBall {
        return {
            id: ball,
            ...toXY(ball.getPosition()),
            radius: ball.getBallRadius(),
            look: this.getLook(ball),
            potted: ball.isPotted(),
            velocity: toXY(ball.getSpeed()),
            slip: {
                x: ball.getRollSpeed().getX() - ball.getSpeed().getX(),
                y: ball.getRollSpeed().getY() - ball.getSpeed().getY(),
            },
            spin: ball.getSideSpin() / ball.getBallRadius(),
        };
    }

    private getMovingBalls(ballSet: TableBallSet): MovingBall[] {
        return ballSet.map(ball => this.toBall(ball));
    }

    private getLook(ball: TableBall): BallAppearance {
        const look = this.ballLook?.(ball);
        if (look) {
            return look;
        }
        const type = ball.getBallType();
        return type === 'pool' ? 'white' : type;
    }
}
