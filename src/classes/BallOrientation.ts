/**
 * Orientation of a ball as a 3x3 rotation matrix (row-major), used only for rendering.
 *
 * Screen space: x to the right, y down, z towards the viewer (camera above the table).
 * A direction d on the ball surface is visible when (R·d).z > 0.
 */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function multiply(a: Mat3, b: Mat3): Mat3 {
    const r = [0, 0, 0, 0, 0, 0, 0, 0, 0] as Mat3;
    for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
            r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
        }
    }
    return r;
}

/**
 * Rotation by `angle` around the unit `axis` (Rodrigues' formula).
 */
export function axisAngle(ax: number, ay: number, az: number, angle: number): Mat3 {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const t = 1 - c;
    return [
        t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay,
        t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax,
        t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c,
    ];
}

export function apply(m: Mat3, x: number, y: number, z: number): [number, number, number] {
    return [
        m[0] * x + m[1] * y + m[2] * z,
        m[3] * x + m[4] * y + m[5] * z,
        m[6] * x + m[7] * y + m[8] * z,
    ];
}

/**
 * Rolling on the table: surface displacement (dx, dy) in screen units, ball radius r in screen units.
 * The rotation axis lies in the table plane, perpendicular to the displacement (z × d), angle = |d| / r.
 */
export function roll(m: Mat3, dx: number, dy: number, r: number): Mat3 {
    const length = Math.hypot(dx, dy);
    if (!length || !r) {
        return m;
    }
    return multiply(axisAngle(-dy / length, dx / length, 0, length / r), m);
}

/**
 * Spinning around the vertical axis (side spin), positive angle = clockwise on screen.
 */
export function spin(m: Mat3, angle: number): Mat3 {
    return angle ? multiply(axisAngle(0, 0, 1, angle), m) : m;
}

/**
 * Pseudo-random initial orientation, so that the marks of different balls are not aligned.
 */
export function randomOrientation(): Mat3 {
    const a = Math.random() * Math.PI * 2;
    const b = Math.random() * Math.PI * 2;
    const c = Math.random() * Math.PI * 2;
    return multiply(axisAngle(0, 0, 1, c), multiply(axisAngle(0, 1, 0, b), axisAngle(1, 0, 0, a)));
}
