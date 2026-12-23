import type { SnookrPhysics } from './SnookrPhysics';
import { MAX_TIP_OFFSET, SHOT_POWER_TO_SPEED } from './snookrRealPhysics';
import type { Vector } from './Vector';

export interface CueLaunch {
    /** The shot power of the game, up to maxShotPower */
    shotPower: number;
    /** The shot in the units of the shot power (its direction and length) */
    shot: Vector;
    /** The speed, the roll speed and the side spin the cue ball gets (see SnookrBall) */
    speed: Vector;
    rollSpeed: Vector;
    sideSpin: number;
}

/**
 * The spin 1 of the player as a part of the speed of the cue ball: an impulse at the offset b from the centre of a
 * sphere gives ωR = 5/2 · b/R · v.
 */
const SPIN_TO_SPEED = 5 / 2 * MAX_TIP_OFFSET;

/**
 * How the cue ball leaves the tip: the shot of the game (its length is the shot power, at most maxShotPower) and the
 * spin of the player (forward and side, see SpinPower) give the speed and the spins of the cue ball. The same for the
 * shots of the mouse, of the API and of the simulation.
 */
export function cueLaunch(physics: SnookrPhysics, shot: Vector, forward: number, side: number): CueLaunch {
    const shotPower = Math.min(physics.getSetting('maxShotPower'), shot.getLength());
    const limited = shot.clone().normalize(shotPower);
    // the shot power of the game as the real speed of the cue ball
    const speed = limited.clone().scale(SHOT_POWER_TO_SPEED);
    return {
        shotPower,
        shot: limited,
        speed,
        rollSpeed: speed.clone().scale(forward * SPIN_TO_SPEED),
        // the tip on the right turns the ball counterclockwise
        sideSpin: -side * SPIN_TO_SPEED * speed.getLength(),
    };
}
