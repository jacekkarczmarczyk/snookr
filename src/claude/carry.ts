import type { XY } from '../api/types';

/** The cue ball in hand carried over the table (SNKR-162), at a moment of the way */
export interface CarriedBall {
    /** Where the ball is seen */
    at: XY;
    /** The place on the cloth right under it: its shadow */
    under: XY;
    /** 0 on the cloth … 1 at the top */
    height: number;
}

/** How far the way of the ball bends aside at the top, as a part of the way: the ball goes over the others, not through them */
const BEND = 0.03;

/** How long the ball is carried (ms): to lift it and put it down, and per unit of the way */
const TIME = { lift: 550, perUnit: 9 };

export function carryTime(from: XY, to: XY): number {
    return TIME.lift + TIME.perUnit * Math.hypot(to.x - from.x, to.y - from.y);
}

/** @param part of the time, 0 … 1 */
export function carriedAt(from: XY, to: XY, part: number): CarriedBall {
    const way = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const done = (1 - Math.cos(Math.PI * part)) / 2;
    const under = { x: from.x + (to.x - from.x) * done, y: from.y + (to.y - from.y) * done };
    // up fast, then level, then down: over the other balls nearly all the way
    const height = part <= 0 || part >= 1 ? 0 : Math.sin(Math.PI * part) ** 0.7;
    // aside to where it is up on the screen (the table x); a way straight up or down bends to the right
    let aside = { x: -(to.y - from.y) / way, y: (to.x - from.x) / way };
    if (aside.x < 0 || aside.x === 0 && aside.y < 0) {
        aside = { x: -aside.x, y: -aside.y };
    }
    const off = height * BEND * way;
    return { at: { x: under.x + aside.x * off, y: under.y + aside.y * off }, under, height };
}
