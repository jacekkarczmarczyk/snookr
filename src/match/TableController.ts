import { Point } from '../math/Point';
import { addCueSample, getStrokeDeviation, getStrokePower } from './cueStroke';
import type { CueSample } from './cueStroke';
import type { TableBall } from '../physics/TableBall';
import type { TableBallSet } from '../physics/TableBallSet';
import type { HeldCueBall, GameRenderer } from '../table/GameRenderer';
import { Vector } from '../math/Vector';

export interface CurrentGameState {
    playing: boolean;
    shooting: boolean;
    settingCueBall: boolean;
}

/** A shot of the mouse: the speed of the cue ball, how crooked the stroke was (see getStrokeDeviation) */
export interface MouseShot {
    speed: Vector;
    deviation?: number;
}

type DragData =
    | { mode: 'cueBall'; startPosition: Point; dragOffset: Vector; centerOffset: Vector }
    | { mode: 'cue'; startPosition: Point; dragOffset: Vector; samples: CueSample[] };

export class TableController {
    private shotFiredCallback: (data: MouseShot) => void = () => null;
    private cueBallPositionChangedCallback: (data: { position: Point }) => void = () => null;
    private positionValidator: (position: Point) => boolean = () => true;
    private ghostScreenPosition: Point | null = null;
    /** The ghost ball of the cue aimed without the mouse (see aimAt), null: none; undefined: the mouse aims, it is under it */
    private aimedGhost: Point | null | undefined;
    private dragData: DragData | null = null;
    private cueScreenDistance: number | null = null;
    private mouseOnCueBall = false;

    onCueBallPositionChanged(callback: (data: { position: Point }) => void): this {
        this.cueBallPositionChangedCallback = callback;
        return this;
    }

    onShotFired(callback: (data: MouseShot) => void): this {
        this.shotFiredCallback = callback;
        return this;
    }

    setPositionValidator(positionValidator: (position: Point) => boolean): this {
        this.positionValidator = positionValidator;
        return this;
    }

    /**
     * @param ghostBlur how blurred the ghost ball is (ball radii, SNKR-85), 0: sharp
     * @param sideSpin −1 … 1: the cue moves aside with it (SNKR-138)
     * @param held where the cue ball in hand is seen while a player without the mouse carries it (SNKR-162)
     * @param contact the ghost ball there (screen coordinates), not under the mouse that aims (SNKR-170)
     * @param declares the mouse picks the ball and the pocket: no ghost ball under it yet (SNKR-226)
     */
    repaint(tableRenderer: GameRenderer, ballSet: TableBallSet, cueBall: TableBall, { shooting, settingCueBall }: CurrentGameState, ghostBlur = 0, sideSpin = 0, held: HeldCueBall | null = null, contact: Point | null = null, declares = false): void {
        const screenCueBallOffset = this.getScreenCueBallOffset(settingCueBall);
        const ghostScreenPosition = this.getScreenGhostPosition(shooting);

        tableRenderer.invalidateCanvasSize();
        const aimed = this.aimedGhost !== undefined;
        tableRenderer.paintCanvas(ballSet, cueBall, aimed ? this.aimedGhost! : declares ? null : contact ?? ghostScreenPosition, shooting, settingCueBall, screenCueBallOffset, this.isPointerOnCueBall(), ghostBlur, aimed || contact !== null, held);
        if (this.cueScreenDistance) {
            tableRenderer.paintCue(cueBall, shooting, this.isDraggingCueBall(settingCueBall), settingCueBall, this.isPointerOnCueBall(), ghostScreenPosition, this.cueScreenDistance, sideSpin, held);
        }
    }

    getScreenGhostPosition(shooting: boolean): Point | null {
        return this.isDraggingCue(shooting) ? this.dragData!.startPosition : this.ghostScreenPosition;
    }

    /**
     * Where the mouse aims the cue (screen coordinates), null: it does not; held: with its button held, the cue is drawn
     */
    getMouseAim({ shooting, settingCueBall }: CurrentGameState): { at: Point; held: boolean } | null {
        const at = this.getScreenGhostPosition(shooting);
        const held = this.isDraggingCue(shooting);
        const aims = shooting && this.aimedGhost === undefined && !this.isDraggingCueBall(settingCueBall) && (held || !this.mouseOnCueBall);
        return aims && at ? { at, held } : null;
    }

    getScreenCueBallOffset(settingCueBall: boolean): Vector {
        return this.isDraggingCueBall(settingCueBall) ? this.dragData!.dragOffset : Vector.create();
    }

    isPointerOnCueBall(): boolean {
        return this.mouseOnCueBall;
    }

    /**
     * The cue aimed at the point (screen coordinates) without the mouse, e.g. by the player of the API; null: no aim
     * shown.
     *
     * @param pull how far the tip is drawn back from the cue ball (ball radii), as in feathering
     * @param ghost where the ghost ball is drawn, faint (screen coordinates, SNKR-159); null: nowhere
     */
    aimAt(screenPosition: Point | null, tableRenderer: GameRenderer, cueBall: TableBall, pull = 0, ghost: Point | null = null): void {
        this.dragData = null;
        this.ghostScreenPosition = screenPosition;
        this.aimedGhost = ghost;
        this.mouseOnCueBall = false;
        this.cueScreenDistance = tableRenderer.getScreenSize(cueBall.getBallRadius() * (1 + pull));
    }

    handleMouseDown(event: MouseEvent, tableRenderer: GameRenderer, cueBall: TableBall, { shooting, settingCueBall }: CurrentGameState): void {
        if (event.target !== tableRenderer.canvasElement) {
            return;
        }

        if ((!shooting && !settingCueBall) || !this.ghostScreenPosition) {
            return;
        }

        if (settingCueBall && this.mouseOnCueBall) {
            this.dragData = {
                mode: 'cueBall',
                startPosition: this.ghostScreenPosition,
                dragOffset: Vector.create(),
                centerOffset: tableRenderer.getTablePosition(this.ghostScreenPosition).createVectorTo(cueBall.getPosition())
            };
        } else if (shooting) {
            this.dragData = {
                mode: 'cue',
                startPosition: this.ghostScreenPosition,
                dragOffset: Vector.create(),
                samples: [{ time: event.timeStamp, x: event.clientX, y: event.clientY }],
            };
        }
    }

    handleMouseUp(_event: MouseEvent, tableRenderer: GameRenderer, cueBall: TableBall, { settingCueBall }: CurrentGameState): void {
        if (this.isDraggingCueBall(settingCueBall)) {
            this.cueBallPositionChangedCallback({
                position: tableRenderer.getTablePosition(tableRenderer.getScreenPosition(cueBall.getPosition()).translate(this.dragData!.dragOffset))
            });
        }
        this.dragData = null;
        this.cueScreenDistance = tableRenderer.getScreenSize(cueBall.getBallRadius());
    }

    isDraggingCue(shooting: boolean): boolean {
        return shooting && this.dragData?.mode === 'cue';
    }

    isDraggingCueBall(settingCueBall: boolean): boolean {
        return settingCueBall && this.dragData?.mode === 'cueBall';
    }

    handleMouseMove(event: MouseEvent, tableRenderer: GameRenderer, cueBall: TableBall, { shooting, settingCueBall }: CurrentGameState): void {
        this.ghostScreenPosition = tableRenderer.getPointer(event);
        this.aimedGhost = undefined;
        const cueBallTablePosition = cueBall.getPosition();
        const mouseTablePosition = tableRenderer.getTablePosition(this.ghostScreenPosition);
        this.mouseOnCueBall = this.isDraggingCueBall(settingCueBall) || cueBallTablePosition.getDistance(mouseTablePosition) < cueBall.getBallRadius();

        if (this.cueScreenDistance === null) {
            this.cueScreenDistance = tableRenderer.getScreenSize(cueBall.getBallRadius());
        }

        if (this.isDraggingCue(shooting)) {
            this.handleCueDrag(event, tableRenderer, cueBall);
        } else if (this.isDraggingCueBall(settingCueBall)) {
            this.handleCueBallDrag(event, tableRenderer, cueBall);
        }
    }

    handleCueDrag(event: MouseEvent, tableRenderer: GameRenderer, cueBall: TableBall): void {
        const dragData = this.dragData;
        if (dragData?.mode !== 'cue') {
            return;
        }
        const initialCueScreenDistance = tableRenderer.getScreenSize(cueBall.getBallRadius());
        // the position in the window: layerX/Y are relative to the element under the mouse, so they jumped as the mouse left
        // the table and the cue struck by itself
        dragData.dragOffset = dragData.startPosition.createVectorTo(tableRenderer.getPointer(event));
        dragData.samples = addCueSample(dragData.samples, { time: event.timeStamp, x: event.clientX, y: event.clientY });

        if (dragData.dragOffset.getY() + initialCueScreenDistance < 0) {
            // the power from the hand speed at the end of the stroke, not from the pixels of the last mouse event
            this.shotFiredCallback({
                speed: cueBall.getPosition().createVectorTo(tableRenderer.getTablePosition(dragData.startPosition)).normalize(getStrokePower(dragData.samples)),
                deviation: getStrokeDeviation(dragData.samples),
            });
            this.dragData = null;
            this.cueScreenDistance = initialCueScreenDistance;
        } else {
            this.cueScreenDistance = initialCueScreenDistance + dragData.dragOffset.getY();
        }
    }

    handleCueBallDrag(event: MouseEvent, tableRenderer: GameRenderer, cueBall: TableBall): void {
        const dragData = this.dragData;
        if (dragData?.mode !== 'cueBall') {
            return;
        }

        const tableNewPosition = tableRenderer.getTablePosition(tableRenderer.getPointer(event)).translate(dragData.centerOffset);
        const screenNewPosition = tableRenderer.getScreenPosition(tableNewPosition);
        const tableOldPosition = cueBall.getPosition();
        const screenOldPosition = tableRenderer.getScreenPosition(tableOldPosition);
        const w = screenOldPosition.createVectorTo(screenNewPosition);
        let d = w.getLength();

        do {
            if (this.positionValidator(tableRenderer.getTablePosition(screenOldPosition.translate(w)))) {
                break;
            }
            w.scale((d - 1) / d);
            d = d - 1;
        } while (d > 0);

        dragData.dragOffset = w;
    }
}
