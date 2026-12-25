import { DEFAULT_STEPS_PER_SECOND } from './snookrPhysicsClock';

/**
 * The physics in the units of the game: the radius of a ball is 1, the time of one physics step is 1. Below the
 * values of a real table and how they become those units.
 */

/** Metres in one unit of the table: the radius of a snooker ball (52.5 mm, WPBSA rules) */
export const METRES_PER_UNIT = 0.02625;

const GRAVITY = 9.81;

/** The values of the physics that can be tuned (tunePhysics), in real units */
export interface PhysicsTuning {
    /**
     * How many times faster than on a real table the balls move (on the same paths).
     * Real: 1. It was 3 (chosen by the user, 2026-12-22) while the sliding and the losses in the collisions were
     * missing; 1.7 with them (2026-12-23).
     */
    timeScale: number;
    /**
     * The rolling resistance of the cloth: the ball slows down by rollingResistance · g, the same at every speed, so
     * the distance grows with the square of the speed.
     * Real: about 0.01, 0.005 – 0.015 depending on the cloth (Dr. Dave Alciatore, TP B.2 and "approximate values for
     * pool equipment properties", billiards.colostate.edu).
     */
    rollingResistance: number;
    /**
     * The sliding friction of the cloth: a ball whose bottom slides on the cloth (v ≠ ωR) is slowed or sped up by
     * slidingFriction · g till it rolls.
     * Real: 0.2 for pool (Dr. Dave Alciatore, TP B.2; also the value of pooltool). Pooltool takes 0.5 for snooker, but
     * says itself that its values are not well researched.
     */
    slidingFriction: number;
    /**
     * How fast the spin around the vertical axis (the side spin) wears off on the cloth (rad/s²).
     * Real: about 10; 10.9 from the parameters of pooltool (u_sp = 4/9 R, the loss 5 u_sp g / 2R).
     */
    sideSpinLoss: number;
    /**
     * The furthest from the centre of the cue ball the tip can hit it without a miscue, in its radii (the spin 1 of
     * the players).
     * Real: 0.5, the largest measured about 0.55 (Dr. Dave Alciatore, the miscue limit).
     */
    maxTipOffset: number;
    /**
     * The speed of the cue ball after the strongest shot (m/s).
     * Real: 11 – 13 m/s for a very good power break in pool, up to 15 m/s very rarely (Dr. Dave, "How fast do pros
     * hit break shots"); no measurement for snooker found.
     */
    maxShotSpeed: number;
    /**
     * The part of their speed towards each other two balls keep after a collision (the coefficient of restitution).
     * Real: 0.92 – 0.98 (0.95 in pooltool).
     */
    ballRestitution: number;
    /** The friction of two balls (ballFriction) times this: 1 as measured, 0 no throw */
    ballFrictionScale: number;
    /**
     * The part of the speed the rubber of the cushion gives back.
     * Real: 0.98, fitted to measured snooker balls up to 2.5 m/s across the cushion (Mathavan, Jackson, Parkin 2010).
     * The ball loses more: a part goes into the frictions of the impact and into the sliding after it.
     */
    cushionRestitution: number;
    /**
     * The friction of the nose of the cushion on the ball.
     * Real: 0.14 in the same paper, but then the check side changes the rebound by a degree or two only; pooltool
     * takes 0.5 for snooker, 0.2 for pool. 0.3 by feel.
     */
    cushionFriction: number;
    /**
     * Over CUSHION_RIGID_SPEED across the cushion the rubber gives way more and loses more: the restitution falls by
     * this for each m/s. No measurement found, chosen by feel.
     */
    cushionSpeedLoss: number;
}

export const DEFAULT_TUNING: Readonly<PhysicsTuning> = {
    timeScale: 1.7,
    rollingResistance: 0.01,
    slidingFriction: 0.2,
    sideSpinLoss: 10.9,
    maxTipOffset: 0.5,
    maxShotSpeed: 12,
    ballRestitution: 0.95,
    ballFrictionScale: 1,
    cushionRestitution: 0.98,
    cushionFriction: 0.3,
    cushionSpeedLoss: 0.05,
};

/**
 * The friction of two balls sliding on each other: a + b · e^(−c · v), v the speed they slide with (m/s): less at
 * speed, so a hard shot throws the object ball less.
 * Real: the fit of Dr. Dave Alciatore (TP A.14), as pooltool has it.
 */
const BALL_FRICTION_A = 9.951e-3;
const BALL_FRICTION_B = 0.108;
const BALL_FRICTION_C = 1.088;

/** The speed across the cushion (m/s) up to which its rubber hardly gives way, and the least it gives back over it */
const CUSHION_RIGID_SPEED = 2.5;
const CUSHION_LEAST_RESTITUTION = 0.6;

/**
 * The height of the nose of the cushions over the centre of the ball, in its radii.
 * Real: snooker 28 mm over the cloth (pooltool), pool 0.64 of the diameter of the ball (pooltool; WPA 62.5 – 64.5 %).
 */
export const SNOOKER_CUSHION_NOSE = 0.028 / METRES_PER_UNIT - 1;

/** The strongest shot in the settings of the games (maxShotPower of the snooker, the shot power before the units) */
const GAME_MAX_SHOT_POWER = 8.5;

let tuning: Readonly<PhysicsTuning> = DEFAULT_TUNING;

/** The values below follow tunePhysics (the importing modules see the new ones) */

export let SLIDING_FRICTION: number;
export let BALL_RESTITUTION: number;
export let CUSHION_FRICTION: number;

/** The rolling resistance as the loss of the speed in one physics step (units per step per step) */
export let ROLLING_DECELERATION: number;

/** The sliding friction as the change of the speed in one physics step (units per step per step) */
export let SLIDING_DECELERATION: number;

/** The loss of the side spin (the speed of the equator of the ball) in one physics step (units per step per step) */
export let SIDE_SPIN_DECELERATION: number;

/**
 * The shot power of the games (up to maxShotPower, 8.5 in snooker) times this is the speed of the cue ball: the
 * strongest snooker shot gives maxShotSpeed.
 */
export let SHOT_POWER_TO_SPEED: number;

/**
 * The spin 1 of the player as a part of the speed of the cue ball: an impulse at the offset b from the centre of a
 * sphere gives ωR = 5/2 · b/R · v.
 */
export let SPIN_TO_SPEED: number;

/**
 * Sets the values of the physics, the ones not given to their defaults. For the whole page: the game and the
 * simulations; not with the balls rolling.
 */
export function tunePhysics(values: Partial<PhysicsTuning> = {}): void {
    tuning = { ...DEFAULT_TUNING, ...values };
    // an acceleration in 1/s² of the ball radius (units per s²) as the change of the speed in one physics step
    const toUnits = (perSecond: number): number => perSecond / DEFAULT_STEPS_PER_SECOND ** 2 * tuning.timeScale ** 2;
    SLIDING_FRICTION = tuning.slidingFriction;
    BALL_RESTITUTION = tuning.ballRestitution;
    CUSHION_FRICTION = tuning.cushionFriction;
    ROLLING_DECELERATION = toUnits(tuning.rollingResistance * GRAVITY / METRES_PER_UNIT);
    SLIDING_DECELERATION = toUnits(tuning.slidingFriction * GRAVITY / METRES_PER_UNIT);
    SIDE_SPIN_DECELERATION = toUnits(tuning.sideSpinLoss);
    SHOT_POWER_TO_SPEED = speedToUnits(tuning.maxShotSpeed) / GAME_MAX_SHOT_POWER;
    SPIN_TO_SPEED = 5 / 2 * tuning.maxTipOffset;
}

tunePhysics();

/** The values the physics goes by now */
export function getPhysicsTuning(): Readonly<PhysicsTuning> {
    return tuning;
}

export function isSameTuning(one: Readonly<PhysicsTuning>, other: Readonly<PhysicsTuning>): boolean {
    return (Object.keys(DEFAULT_TUNING) as (keyof PhysicsTuning)[]).every(key => one[key] === other[key]);
}

/** A speed in m/s in units of the table per physics step */
export function speedToUnits(metresPerSecond: number): number {
    return metresPerSecond / METRES_PER_UNIT / DEFAULT_STEPS_PER_SECOND * tuning.timeScale;
}

/** A speed in units of the table per physics step in m/s */
export function speedFromUnits(units: number): number {
    return units / speedToUnits(1);
}

/** The friction of two balls sliding on each other with the speed (units per step) */
export function ballFriction(slip: number): number {
    return tuning.ballFrictionScale * (BALL_FRICTION_A + BALL_FRICTION_B * Math.exp(-BALL_FRICTION_C * speedFromUnits(slip)));
}

/** The restitution of a cushion hit with the speed across it (units per step) */
export function cushionRestitution(speed: number): number {
    const over = Math.max(0, speedFromUnits(speed) - CUSHION_RIGID_SPEED);
    return Math.max(CUSHION_LEAST_RESTITUTION, tuning.cushionRestitution - tuning.cushionSpeedLoss * over);
}
