import { describe, expect, it } from 'vitest';
import { Point } from '../math/Point';
import type { TableBall } from '../physics/TableBall';
import type { TableBallSet } from '../physics/TableBallSet';
import type { GameRenderer } from '../table/GameRenderer';
import { TableController } from './TableController';
import type { MouseShot } from './TableController';

const SHOOTING = { playing: true, shooting: true, settingCueBall: false };

/** 10 px per table unit; the cue ball at (500, 300) px of the table, whose corner is `left` px from that of the window */
function setUp(left = 0) {
    const canvas = {};
    const renderer = {
        canvasElement: canvas,
        getPointer: ({ clientX, clientY }: MouseEvent) => Point.create(clientX - left, clientY),
        getTablePosition: (point: Point) => Point.create(point.getX() / 10, point.getY() / 10),
        getScreenPosition: (point: Point) => Point.create(point.getX() * 10, point.getY() * 10),
        getScreenSize: (size: number) => size * 10,
    } as unknown as GameRenderer;
    const cueBall = { getPosition: () => Point.create(50, 30), getBallRadius: () => 1 } as unknown as TableBall;
    const shots: MouseShot[] = [];
    const controller = new TableController().onShotFired(shot => shots.push(shot));
    /** layerX/Y as the browser gives them: relative to the element under the mouse, the table or the board below it */
    const event = (time: number, x: number, y: number, boardTop = 600) => ({
        target: canvas, timeStamp: time, clientX: x, clientY: y, layerX: x, layerY: y >= boardTop ? y - boardTop : y,
    } as unknown as MouseEvent);
    const move = (time: number, x: number, y: number) => controller.handleMouseMove(event(time, x, y), renderer, cueBall, SHOOTING);
    const down = (time: number, x: number, y: number) => controller.handleMouseDown(event(time, x, y), renderer, cueBall, SHOOTING);
    return { controller, shots, move, down, renderer, cueBall };
}

describe('the ghost ball', () => {
    it('is faint and where the player without the mouse gives it, else under the mouse (SNKR-159)', () => {
        const { controller, move, renderer, cueBall } = setUp();
        const painted: { ghost: Point | null; faint: boolean }[] = [];
        const aims: (Point | null)[] = [];
        Object.assign(renderer, {
            invalidateCanvasSize: () => undefined,
            paintCanvas: (...args: Parameters<GameRenderer['paintCanvas']>) => painted.push({ ghost: args[2], faint: args[8]! }),
            paintCue: (...args: Parameters<GameRenderer['paintCue']>) => aims.push(args[5]),
        });
        const repaint = (declares = false) => controller.repaint(renderer, {} as TableBallSet, cueBall, SHOOTING, 0, 0, null, null, declares);
        const [aim, ghost] = [Point.create(800, 300), Point.create(700, 300)];

        controller.aimAt(aim, renderer, cueBall, 0, ghost);
        repaint();
        controller.aimAt(aim, renderer, cueBall);
        repaint();
        move(0, 600, 500);
        repaint();

        expect(painted).toEqual([{ ghost, faint: true }, { ghost: null, faint: true }, { ghost: Point.create(600, 500), faint: false }]);
        // the cue points at the aim all the same
        expect(aims).toEqual([aim, aim, Point.create(600, 500)]);

        // the mouse picks the ball and the pocket first (SNKR-226)
        repaint(true);
        expect(painted[3].ghost).toBeNull();
    });
});

describe('the aim of the mouse (SNKR-170)', () => {
    it('is under the mouse, stays while the button is held; none over the cue ball or when the cue is aimed without the mouse', () => {
        const { controller, move, down, renderer, cueBall } = setUp();
        expect(controller.getMouseAim(SHOOTING)).toBeNull();
        move(0, 500, 200);
        expect(controller.getMouseAim(SHOOTING)).toEqual({ at: Point.create(500, 200), held: false });
        expect(controller.getMouseAim({ ...SHOOTING, shooting: false })).toBeNull();
        down(10, 500, 200);
        move(20, 500, 240);
        expect(controller.getMouseAim(SHOOTING)).toEqual({ at: Point.create(500, 200), held: true });
        // the cue drawn over the cue ball
        move(30, 500, 302);
        expect(controller.getMouseAim(SHOOTING)).toMatchObject({ held: true });

        controller.handleMouseUp({} as MouseEvent, renderer, cueBall, SHOOTING);
        expect(controller.getMouseAim(SHOOTING)).toBeNull();
        controller.aimAt(Point.create(800, 300), renderer, cueBall);
        expect(controller.getMouseAim(SHOOTING)).toBeNull();
    });
});

describe('the table in the middle of the window (SNKR-191)', () => {
    it('is aimed at from its own corner, also while the cue is drawn', () => {
        const { controller, shots, move, down } = setUp(80);
        move(0, 780, 300);
        expect(controller.getMouseAim(SHOOTING)).toEqual({ at: Point.create(700, 300), held: false });
        down(10, 780, 300);
        move(20, 780, 380);
        move(60, 780, 280);
        expect(shots).toHaveLength(1);
        // straight to the right of the table (y) towards the point under the mouse
        expect(shots[0].speed.getX()).toBeGreaterThan(0);
        expect(shots[0].speed.getY()).toBeCloseTo(0);
    });
});

describe('the cue drawn with the mouse', () => {
    it('is still drawn when the mouse leaves the table, and strikes when pushed forward', () => {
        const { controller, shots, move, down } = setUp();
        move(0, 700, 500);
        down(10, 700, 500);
        move(20, 700, 580);
        // over the board, then below the window
        move(30, 700, 620);
        move(40, 700, 900);
        expect(shots).toEqual([]);
        expect(controller.isDraggingCue(true)).toBe(true);

        move(50, 700, 610);
        expect(shots).toEqual([]);
        move(60, 700, 480);
        expect(shots).toHaveLength(1);
        expect(shots[0].speed.getLength()).toBeGreaterThan(1);
        expect(shots[0].deviation).toBeCloseTo(0);
    });
});
