import { CUSHION_FRICTION, cushionRestitution, SLIDING_FRICTION } from './snookrRealPhysics';

/** The steps of the compression, and at most twice as many of the rebound (each gives the ball a part of the impulse) */
const STEPS = 40;

/**
 * The ball after the impact (one array, written over by the next one): the speed along and into the cushion, the
 * roll speed along and into it, the side spin.
 */
export const cushionResult = new Float64Array(5);

/**
 * The impact of a ball on a cushion: S. Mathavan, M. R. Jackson, R. M. Parkin, "A theoretical analysis of billiard
 * ball dynamics under cushion impacts" (2010). The nose of the cushion touches the ball above its centre, so it also
 * presses the ball on the cloth: there is friction at both points, and its direction changes during the impact as the
 * ball stops sliding or starts to slide the other way. So the impact is added up in small steps of the impulse: till
 * the ball is stopped, then till the cushion gave back its part of the energy.
 *
 * The frame: n into the cushion, t along it, t = (−ny, nx). The mass and the radius of the ball are 1.
 *
 * @param vt the speed along the cushion
 * @param vn the speed into the cushion, above 0
 * @param ut the roll speed along the cushion
 * @param un the roll speed into the cushion
 * @param w the side spin (the speed of the equator, + clockwise)
 * @param noseSin the height of the nose of the cushion over the centre of the ball, in its radii
 */
export function cushionImpact(vt: number, vn: number, ut: number, un: number, w: number, noseSin: number): void {
    const noseCos = Math.sqrt(1 - noseSin * noseSin);
    const restitution = cushionRestitution(vn);
    const impulse = vn / STEPS;
    let work = 0;
    let compressing = true;
    let left = 0;

    for (let k = 0; k < 6 * STEPS; k++) {
        // the slip at the nose (along the cushion, up) and at the cloth, 0 … 1 when less than a step of the friction
        const noseT = vt + ut * noseSin + w * noseCos;
        const noseUp = -vn * noseSin - un;
        const nose = CUSHION_FRICTION / Math.max(Math.sqrt(noseT * noseT + noseUp * noseUp), 3.5 * CUSHION_FRICTION * impulse);
        const frictionT = nose * noseT;
        const frictionUp = nose * noseUp;
        const clothT = vt - ut;
        const clothN = vn - un;
        // how hard the cushion presses the ball on the cloth
        const pressed = Math.max(0, noseSin + frictionUp * noseCos);
        const cloth = SLIDING_FRICTION * pressed / Math.max(Math.sqrt(clothT * clothT + clothN * clothN), 3.5 * SLIDING_FRICTION * pressed * impulse, 1e-12);
        const clothFrictionT = cloth * clothT;
        const clothFrictionN = cloth * clothN;

        const slowing = noseCos - frictionUp * noseSin + clothFrictionN;
        let part = impulse;
        let last = false;
        if (compressing && vn <= slowing * impulse) {
            // the ball stops in this step
            part = vn / slowing;
        } else if (!compressing) {
            // the work of the step, from the speed in its middle
            const gained = (-vn + slowing * impulse / 2) * impulse * noseCos;
            if (gained >= left) {
                const a = slowing * noseCos / 2;
                const b = -vn * noseCos;
                part = (Math.sqrt(b * b + 4 * a * left) - b) / (2 * a);
                last = true;
            } else {
                left -= gained;
            }
        }

        const before = vn;
        vt -= (frictionT + clothFrictionT) * part;
        vn -= slowing * part;
        ut -= 2.5 * (frictionT * noseSin - clothFrictionT) * part;
        un += 2.5 * (frictionUp + clothFrictionN) * part;
        w -= 2.5 * frictionT * noseCos * part;

        if (last) {
            break;
        }
        if (compressing) {
            work += (before + vn) / 2 * part * noseCos;
            if (part < impulse || vn <= 0) {
                vn = 0;
                compressing = false;
                left = restitution * restitution * work;
            }
        }
    }

    cushionResult[0] = vt;
    cushionResult[1] = vn;
    cushionResult[2] = ut;
    cushionResult[3] = un;
    cushionResult[4] = w;
}
