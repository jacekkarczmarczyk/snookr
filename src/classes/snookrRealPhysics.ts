import { DEFAULT_STEPS_PER_SECOND } from './snookrPhysicsClock';
import type { Vector } from './Vector';

/**
 * The physics in the units of the game: the radius of a ball is 1, the time of one physics step is 1. Below the
 * values of a real table and how they become those units.
 */

/** Metres in one unit of the table: the radius of a snooker ball (52.5 mm, WPBSA rules) */
export const METRES_PER_UNIT = 0.02625;

const GRAVITY = 9.81;

/**
 * How many times faster than on a real table the balls move (on the same paths).
 * Real: 1. With 1 the balls glide like on ice as long as the sliding and the losses in the collisions of the balls are
 * missing, so 3 for now (chosen by the user, 2026-12-22). With the sliding and the losses (SNKR-27) the user also
 * tried 2; which one stays is still open.
 */
export const TIME_SCALE = 3;

/**
 * The rolling resistance of the cloth: the ball slows down by ROLLING_RESISTANCE · g, the same at every speed, so
 * the distance grows with the square of the speed.
 * Real: about 0.01, 0.005 – 0.015 depending on the cloth (Dr. Dave Alciatore, TP B.2 and "approximate values for
 * pool equipment properties", billiards.colostate.edu).
 */
export const ROLLING_RESISTANCE = 0.01;

/**
 * The speed of the cue ball after the strongest shot (m/s).
 * Real: 11 – 13 m/s for a very good power break in pool, up to 15 m/s very rarely (Dr. Dave, "How fast do pros hit
 * break shots"); no measurement for snooker found.
 */
export const MAX_SHOT_SPEED = 12;

/**
 * The part of the speed across the cushion the ball keeps after the bounce.
 * Real: 0.7 in the typical values of Dr. Dave (TP 7.3), 0.5 – 0.55 measured on one table (azbilliards forum).
 */
export const CUSHION_RESTITUTION = 0.7;

/**
 * The friction of the cloth while the ball slides (its bottom moves on the cloth): the slip of the ball goes into its
 * speed until it rolls.
 * Real: about 0.2 (Dr. Dave Alciatore, TP B.2 and TP B.6, typical ball-cloth sliding friction).
 */
export const SLIDING_FRICTION = 0.2;

/**
 * The part of the speed along the line of the centres kept in a collision of two balls (1 = no loss).
 * Real: 0.92 – 0.98 (Dr. Dave, "approximate values for pool equipment properties").
 */
export const BALL_RESTITUTION = 0.95;

/**
 * The farthest the cue tip can hit from the centre of the ball, as a part of its radius (the full top or bottom spin).
 * Real: about 0.5, farther the cue miscues (Dr. Dave, "miscue limit").
 */
export const MAX_TIP_OFFSET = 0.5;

/** The strongest shot in the settings of the games (maxShotPower of the snooker, the shot power before the units) */
const GAME_MAX_SHOT_POWER = 8.5;

/** A speed in m/s in units of the table per physics step */
export function speedToUnits(metresPerSecond: number): number {
    return metresPerSecond / METRES_PER_UNIT / DEFAULT_STEPS_PER_SECOND * TIME_SCALE;
}

/** A friction coefficient as the change of the speed in one physics step (units per step per step) */
function deceleration(friction: number): number {
    return friction * GRAVITY / METRES_PER_UNIT / DEFAULT_STEPS_PER_SECOND ** 2 * TIME_SCALE ** 2;
}

/** The rolling resistance as the loss of the speed in one physics step */
export const ROLLING_DECELERATION = deceleration(ROLLING_RESISTANCE);

/** The sliding friction as the part of the slip that goes into the speed in one physics step */
export const SLIDING_DECELERATION = deceleration(SLIDING_FRICTION);

/*
 * The slip of a ball (the forwardSpin of SnookrBall): what its speed still gets from its spin until it rolls. With
 * the spin ω, v + slip = 5/7 · v + 2/7 · ωR is the speed the ball rolls with when the sliding ends (a solid sphere);
 * slip 0: the ball rolls.
 */

/**
 * The slip right after the cue hits the ball with the speed, the tip off the centre by the tipOffset part of the
 * radius (positive: above the centre): ωR = 5/2 · tipOffset · v (Dr. Dave, TP A.30), a hit in the centre gives a
 * ball without spin that slides and then rolls with 5/7 of the speed.
 */
export function slipAfterShot(speed: Vector, tipOffset: number): Vector {
    return speed.clone().scale(2 / 7 * (5 / 2 * tipOffset - 1));
}

/**
 * The slip of a ball after a collision changed its speed from before to after: the collision does not change the
 * spin, only the speed (a rolling cue ball that stops on a full hit keeps its spin and follows the object ball).
 * The numbers of the vectors, for the physics on flat arrays.
 */
export function slipAfterCollision(slip: number, before: number, after: number): number {
    return slip + (before - after) * 2 / 7;
}

/**
 * The shot power of the games (up to maxShotPower, 8.5 in snooker) times this is the speed of the cue ball: the
 * strongest snooker shot gives MAX_SHOT_SPEED.
 */
export const SHOT_POWER_TO_SPEED = speedToUnits(MAX_SHOT_SPEED) / GAME_MAX_SHOT_POWER;
