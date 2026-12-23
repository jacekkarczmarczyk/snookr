import type { SnookrPhysics } from './SnookrPhysics';
import { MAX_TIP_OFFSET, SHOT_POWER_TO_SPEED, slipAfterShot } from './snookrRealPhysics';
import type { Vector } from './Vector';

export interface CueLaunch {
    /** The shot power of the game, up to maxShotPower */
    shotPower: number;
    /** The shot in the units of the shot power (its direction and length) */
    shot: Vector;
    /** The speed, the forward spin and the side spin the cue ball gets (real units) */
    speed: Vector;
    forwardSpin: Vector;
    sideSpin: number;
}

/**
 * How the cue ball leaves the tip: the shot of the game (its length is the shot power, at most maxShotPower) and the
 * spin of the player (forward and side, see SpinPower) give the speed and the spins of the cue ball. The same for the
 * shots of the mouse, of the API and of the simulation.
 */
export function cueLaunch(physics: SnookrPhysics, shot: Vector, forward: number, side: number): CueLaunch {
    const shotPower = Math.min(physics.getSetting('maxShotPower'), shot.getLength());
    const limited = shot.clone().normalize(shotPower);
    const sideSpin = -side * shotPower * physics.getSetting('sideSpinScale');
    // the shot power of the game as the real speed of the cue ball
    const speed = limited.clone().scale(SHOT_POWER_TO_SPEED);
    return {
        shotPower,
        shot: limited,
        speed,
        // the top or the bottom spin: where the tip hits the ball (forwardSpinScale of the settings is no longer used)
        forwardSpin: slipAfterShot(speed, forward * MAX_TIP_OFFSET),
        sideSpin,
    };
}
