import { DEFAULT_STEPS_PER_SECOND } from './snookrPhysicsClock';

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
 * missing, so 3 for now (chosen by the user, 2026-12-22).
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

/** The strongest shot in the settings of the games (maxShotPower of the snooker, the shot power before the units) */
const GAME_MAX_SHOT_POWER = 8.5;

/** A speed in m/s in units of the table per physics step */
export function speedToUnits(metresPerSecond: number): number {
    return metresPerSecond / METRES_PER_UNIT / DEFAULT_STEPS_PER_SECOND * TIME_SCALE;
}

/** The rolling resistance as the loss of the speed in one physics step (units per step per step) */
export const ROLLING_DECELERATION = ROLLING_RESISTANCE * GRAVITY / METRES_PER_UNIT / DEFAULT_STEPS_PER_SECOND ** 2 * TIME_SCALE ** 2;

/**
 * The shot power of the games (up to maxShotPower, 8.5 in snooker) times this is the speed of the cue ball: the
 * strongest snooker shot gives MAX_SHOT_SPEED.
 */
export const SHOT_POWER_TO_SPEED = speedToUnits(MAX_SHOT_SPEED) / GAME_MAX_SHOT_POWER;
