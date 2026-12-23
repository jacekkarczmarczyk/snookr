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
 * Real: 1. It was 3 (chosen by the user, 2026-12-22) while the sliding and the losses in the collisions were missing;
 * to be chosen again with them.
 */
export const TIME_SCALE = 2;

/**
 * The rolling resistance of the cloth: the ball slows down by ROLLING_RESISTANCE · g, the same at every speed, so
 * the distance grows with the square of the speed.
 * Real: about 0.01, 0.005 – 0.015 depending on the cloth (Dr. Dave Alciatore, TP B.2 and "approximate values for
 * pool equipment properties", billiards.colostate.edu).
 */
export const ROLLING_RESISTANCE = 0.01;

/**
 * The sliding friction of the cloth: a ball whose bottom slides on the cloth (v ≠ ωR) is slowed or sped up by
 * SLIDING_FRICTION · g till it rolls.
 * Real: 0.2 for pool (Dr. Dave Alciatore, TP B.2; also the value of pooltool). Pooltool takes 0.5 for snooker, but
 * says itself that its values are not well researched.
 */
export const SLIDING_FRICTION = 0.2;

/**
 * How fast the spin around the vertical axis (the side spin) wears off on the cloth (rad/s²).
 * Real: about 10; 10.9 from the parameters of pooltool (u_sp = 4/9 R, the loss 5 u_sp g / 2R).
 */
export const SIDE_SPIN_LOSS = 10.9;

/**
 * The furthest from the centre of the cue ball the tip can hit it without a miscue, in its radii (the spin 1 of the
 * players).
 * Real: 0.5, the largest measured about 0.55 (Dr. Dave Alciatore, the miscue limit).
 */
export const MAX_TIP_OFFSET = 0.5;

/**
 * The speed of the cue ball after the strongest shot (m/s).
 * Real: 11 – 13 m/s for a very good power break in pool, up to 15 m/s very rarely (Dr. Dave, "How fast do pros hit
 * break shots"); no measurement for snooker found.
 */
export const MAX_SHOT_SPEED = 12;

/**
 * The part of their speed towards each other two balls keep after a collision (the coefficient of restitution).
 * Real: 0.92 – 0.98 (0.95 in pooltool).
 */
export const BALL_RESTITUTION = 0.95;

/**
 * The friction of two balls sliding on each other: a + b · e^(−c · v), v the speed they slide with (m/s): less at
 * speed, so a hard shot throws the object ball less.
 * Real: the fit of Dr. Dave Alciatore (TP A.14), as pooltool has it.
 */
const BALL_FRICTION_A = 9.951e-3;
const BALL_FRICTION_B = 0.108;
const BALL_FRICTION_C = 1.088;

/**
 * The cushion: the part of the speed the rubber gives back and the friction of its cloth on the ball.
 * Real: 0.98 and 0.14, fitted to measured snooker balls up to 2.5 m/s across the cushion (Mathavan, Jackson, Parkin
 * 2010). The ball loses more than that: a part goes into the frictions of the impact and into the sliding after it.
 * The friction is taken higher, by feel: with 0.14 the check side changes the rebound by a degree or two only (pooltool
 * takes 0.5 for snooker, 0.2 for pool).
 */
export const CUSHION_RESTITUTION = 0.98;
export const CUSHION_FRICTION = 0.3;

/**
 * Over this speed across the cushion (m/s) the rubber gives way more and loses more: the restitution falls by
 * CUSHION_SPEED_LOSS for each m/s, down to CUSHION_LEAST_RESTITUTION. No measurement found, chosen by feel.
 */
const CUSHION_RIGID_SPEED = 2.5;
const CUSHION_SPEED_LOSS = 0.05;
const CUSHION_LEAST_RESTITUTION = 0.6;

/**
 * The height of the nose of the cushions over the centre of the ball, in its radii.
 * Real: snooker 28 mm over the cloth (pooltool), pool 0.64 of the diameter of the ball (pooltool; WPA 62.5 – 64.5 %).
 */
export const SNOOKER_CUSHION_NOSE = 0.028 / METRES_PER_UNIT - 1;

/** The strongest shot in the settings of the games (maxShotPower of the snooker, the shot power before the units) */
const GAME_MAX_SHOT_POWER = 8.5;

/** A speed in m/s in units of the table per physics step */
export function speedToUnits(metresPerSecond: number): number {
    return metresPerSecond / METRES_PER_UNIT / DEFAULT_STEPS_PER_SECOND * TIME_SCALE;
}

/** A speed in units of the table per physics step in m/s */
export function speedFromUnits(units: number): number {
    return units / speedToUnits(1);
}

/** The friction of two balls sliding on each other with the speed (units per step) */
export function ballFriction(slip: number): number {
    return BALL_FRICTION_A + BALL_FRICTION_B * Math.exp(-BALL_FRICTION_C * speedFromUnits(slip));
}

/** The restitution of a cushion hit with the speed across it (units per step) */
export function cushionRestitution(speed: number): number {
    const over = Math.max(0, speedFromUnits(speed) - CUSHION_RIGID_SPEED);
    return Math.max(CUSHION_LEAST_RESTITUTION, CUSHION_RESTITUTION - CUSHION_SPEED_LOSS * over);
}

/** An acceleration in 1/s² of the ball radius (units per s²) as the change of the speed in one physics step */
const accelerationToUnits = (perSecond: number): number => perSecond / DEFAULT_STEPS_PER_SECOND ** 2 * TIME_SCALE ** 2;

/** The rolling resistance as the loss of the speed in one physics step (units per step per step) */
export const ROLLING_DECELERATION = accelerationToUnits(ROLLING_RESISTANCE * GRAVITY / METRES_PER_UNIT);

/** The sliding friction as the change of the speed in one physics step (units per step per step) */
export const SLIDING_DECELERATION = accelerationToUnits(SLIDING_FRICTION * GRAVITY / METRES_PER_UNIT);

/** The loss of the side spin (the speed of the equator of the ball) in one physics step (units per step per step) */
export const SIDE_SPIN_DECELERATION = accelerationToUnits(SIDE_SPIN_LOSS);

/**
 * The shot power of the games (up to maxShotPower, 8.5 in snooker) times this is the speed of the cue ball: the
 * strongest snooker shot gives MAX_SHOT_SPEED.
 */
export const SHOT_POWER_TO_SPEED = speedToUnits(MAX_SHOT_SPEED) / GAME_MAX_SHOT_POWER;
