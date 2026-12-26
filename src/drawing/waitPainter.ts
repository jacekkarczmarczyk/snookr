import type { BallPainter } from './BallPainter';
import type { XY } from './geometry';

/** The head of a robot (Claude) in a square of 24: its lines (1.8 wide, round ends), then what is filled */
export const ROBOT_LINES = 'M7.5 8h9A2.5 2.5 0 0 1 19 10.5v6a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 16.5v-6A2.5 2.5 0 0 1 7.5 8zM12 8V5M2.5 12.2v2.6M21.5 12.2v2.6M9.8 15.9h4.4';
export const ROBOT_DOTS = 'M12 2.2a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3M9 10.7a1.4 1.4 0 1 0 0 2.8a1.4 1.4 0 1 0 0-2.8M15 10.7a1.4 1.4 0 1 0 0 2.8a1.4 1.4 0 1 0 0-2.8';
/** The middle of the robot in its square */
const ROBOT_MIDDLE: XY = { x: 12, y: 10.6 };
/** How much of its square is seen in the print: the robot reaches almost to the edge of it */
const ROBOT_ROOM = 21.6;

/** The robot fades to the first of these and back to the other one */
const DIMMEST = 0.2;
const STRONGEST = 0.8;
const PULSE_TIME = 2000;

/** The arc grows, then its tail catches up, and it turns all the time (the indeterminate progress of Material Design) */
const ARC_TIME = 1333;
const TURN_TIME = 1568;
const SHORTEST_ARC = 0.1 * Math.PI;
const LONGEST_ARC = 1.5 * Math.PI;

/** How strong the robot is seen at the time (ms): a smooth wave from DIMMEST to STRONGEST */
export function pulse(time: number): number {
    return DIMMEST + (STRONGEST - DIMMEST) * (1 + Math.sin(2 * Math.PI * time / PULSE_TIME)) / 2;
}

const ease = (part: number): number => part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2;

/** The arc of the progress at the time (ms), clockwise from `from` to `to` (radians) */
export function progressArc(time: number): { from: number; to: number } {
    const round = Math.floor(time / ARC_TIME);
    const part = time / ARC_TIME - round;
    const way = LONGEST_ARC - SHORTEST_ARC;
    // a whole number of turns makes no difference: the angles stay small
    const start = (2 * Math.PI * (time % TURN_TIME) / TURN_TIME + round * way) % (2 * Math.PI);
    return {
        from: start + way * ease(Math.max(0, 2 * part - 1)),
        to: start + SHORTEST_ARC + way * ease(Math.min(1, 2 * part)),
    };
}

function drawRobot(context: CanvasRenderingContext2D, size: number): void {
    context.save();
    context.translate(size / 2, size / 2);
    context.scale(size / ROBOT_ROOM, size / ROBOT_ROOM);
    context.translate(-ROBOT_MIDDLE.x, -ROBOT_MIDDLE.y);
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.stroke(new Path2D(ROBOT_LINES));
    context.fill(new Path2D(ROBOT_DOTS));
    context.restore();
}

/** The cue ball while Claude thinks: the robot printed on it, the progress around it */
export function paintWait(context: CanvasRenderingContext2D, painter: BallPainter, { x, y }: XY, radius: number, color: string, time: number): void {
    painter.paintPrinted(context, x, y, radius, drawRobot, pulse(time));

    const { from, to } = progressArc(time);
    context.save();
    context.strokeStyle = color;
    context.lineWidth = Math.max(2.5, radius * 0.2);
    context.lineCap = 'round';
    context.beginPath();
    context.arc(x, y, radius * 1.6, from, to);
    context.stroke();
    context.restore();
}
