import type { SnookrPhysics } from './SnookrPhysics';
import { SHOT_POWER_TO_SPEED } from './snookrRealPhysics';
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
    const forwardSpin = limited.clone().scale(forward * Math.sqrt(shotPower) * physics.getSetting('forwardSpinScale'));
    const sideSpin = -side * shotPower * physics.getSetting('sideSpinScale');
    return {
        shotPower,
        shot: limited,
        // the shot power of the game as the real speed of the cue ball (the spin as much)
        speed: limited.clone().scale(SHOT_POWER_TO_SPEED),
        forwardSpin: forwardSpin.scale(SHOT_POWER_TO_SPEED),
        sideSpin,
    };
}
