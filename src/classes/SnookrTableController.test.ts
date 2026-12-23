import { describe, expect, it } from 'vitest';
import { Point } from './Point';
import type { SnookrBall } from './SnookrBall';
import type { SnookrRenderer } from './SnookrRenderer';
import { SnookrTableController } from './SnookrTableController';
import type { MouseShot } from './SnookrTableController';

const SHOOTING = { playing: true, shooting: true, settingCueBall: false };

/** The table fills the window from its corner, 10 px per table unit; the cue ball at (500, 300) px */
function setUp() {
    const canvas = {};
    const renderer = {
        canvasElement: canvas,
        getTablePosition: (point: Point) => Point.create(point.getX() / 10, point.getY() / 10),
        getScreenPosition: (point: Point) => Point.create(point.getX() * 10, point.getY() * 10),
        getScreenSize: (size: number) => size * 10,
    } as unknown as SnookrRenderer;
    const cueBall = { getPosition: () => Point.create(50, 30), getBallRadius: () => 1 } as unknown as SnookrBall;
    const shots: MouseShot[] = [];
    const controller = new SnookrTableController().onShotFired(shot => shots.push(shot));
    /** layerX/Y as the browser gives them: relative to the element under the mouse, the table or the board below it */
    const event = (time: number, x: number, y: number, boardTop = 600) => ({
        target: canvas, timeStamp: time, clientX: x, clientY: y, layerX: x, layerY: y >= boardTop ? y - boardTop : y,
    } as unknown as MouseEvent);
    const move = (time: number, x: number, y: number) => controller.handleMouseMove(event(time, x, y), renderer, cueBall, SHOOTING);
    const down = (time: number, x: number, y: number) => controller.handleMouseDown(event(time, x, y), renderer, cueBall, SHOOTING);
    return { controller, shots, move, down };
}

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
