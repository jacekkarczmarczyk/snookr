import { DEFAULT_TUNING, SHOT_POWER_TO_SPEED, speedToUnits } from './snookrRealPhysics';
import type { PhysicsTuning } from './snookrRealPhysics';

/**
 * The physics of the table chosen by the player (SNKR-4, SNKR-190): the values to move, the sets to try and the shots to
 * compare them on; their words are in the texts (ui.physics).
 */

export interface TuningKnob {
    key: keyof PhysicsTuning;
    min: number;
    max: number;
    step: number;
}

export const TUNING_KNOBS: readonly TuningKnob[] = [
    { key: 'timeScale', min: 1, max: 3, step: 0.1 },
    { key: 'rollingResistance', min: 0.004, max: 0.02, step: 0.0005 },
    { key: 'slidingFriction', min: 0.1, max: 0.5, step: 0.01 },
    { key: 'sideSpinLoss', min: 2, max: 25, step: 0.5 },
    { key: 'maxTipOffset', min: 0.3, max: 0.7, step: 0.01 },
    { key: 'maxShotSpeed', min: 6, max: 15, step: 0.5 },
    { key: 'ballRestitution', min: 0.85, max: 1, step: 0.005 },
    { key: 'ballFrictionScale', min: 0, max: 2, step: 0.05 },
    { key: 'cushionRestitution', min: 0.7, max: 1, step: 0.005 },
    { key: 'cushionFriction', min: 0, max: 0.6, step: 0.01 },
    { key: 'cushionSpeedLoss', min: 0, max: 0.12, step: 0.005 },
];

export type PhysicsPresetId = 'balanced' | 'tv' | 'club' | 'spin';

export interface PhysicsPreset {
    id: PhysicsPresetId;
    tuning: Readonly<PhysicsTuning>;
}

const preset = (id: PhysicsPresetId, values: Partial<PhysicsTuning>): PhysicsPreset => ({ id, tuning: { ...DEFAULT_TUNING, ...values } });

export const PHYSICS_PRESETS: readonly PhysicsPreset[] = [
    preset('balanced', {}),
    preset('tv', { timeScale: 1.5, rollingResistance: 0.0075, slidingFriction: 0.18, sideSpinLoss: 9, ballRestitution: 0.965, cushionRestitution: 0.99, cushionFriction: 0.26, cushionSpeedLoss: 0.035 }),
    preset('club', { timeScale: 1.7, rollingResistance: 0.0135, slidingFriction: 0.24, sideSpinLoss: 13, ballRestitution: 0.94, cushionRestitution: 0.9, cushionFriction: 0.32, cushionSpeedLoss: 0.06 }),
    preset('spin', { timeScale: 1.8, rollingResistance: 0.009, slidingFriction: 0.15, sideSpinLoss: 6, maxTipOffset: 0.6, cushionFriction: 0.4 }),
];

/** Radians: 0 along the table (y grows), π/2 across it (x grows) */
type Direction = number;

export type TestShotId = 'stop' | 'follow' | 'draw' | 'drawfar' | 'cutsoft' | 'cuthard' | 'cutdraw' | 'side0' | 'angle' | 'running' | 'check' | 'anglehard' | 'lag' | 'around';

export interface TestShot {
    id: TestShotId;
    /** The cue ball: the parts of the width (x) and of the length (y) of the table between the pockets */
    from: { x: number; y: number };
    direction: Direction;
    /** The object ball: how far along the line of the shot the balls meet (ball radii), the cut (degrees, + to the right) */
    object?: { distance: number; cut: number };
    /** The speed of the cue ball (m/s) */
    speed: number;
    spin: { forward: number; side: number };
}

const DEGREES = Math.PI / 180;

export const TEST_SHOTS: readonly TestShot[] = [
    { id: 'stop', from: { x: 0.4, y: 0.45 }, direction: 25 * DEGREES, object: { distance: 10, cut: 0 }, speed: 2.5, spin: { forward: 0, side: 0 } },
    { id: 'follow', from: { x: 0.4, y: 0.3 }, direction: 25 * DEGREES, object: { distance: 10, cut: 0 }, speed: 2.5, spin: { forward: 0.8, side: 0 } },
    { id: 'draw', from: { x: 0.75, y: 0.55 }, direction: 25 * DEGREES, object: { distance: 10, cut: 0 }, speed: 3, spin: { forward: -0.9, side: 0 } },
    { id: 'drawfar', from: { x: 0.45, y: 0.3 }, direction: 25 * DEGREES, object: { distance: 45, cut: 0 }, speed: 3.5, spin: { forward: -0.9, side: 0 } },
    { id: 'cutsoft', from: { x: 0.3, y: 0.3 }, direction: 0, object: { distance: 25, cut: 35 }, speed: 1.5, spin: { forward: 0.4, side: 0 } },
    { id: 'cuthard', from: { x: 0.3, y: 0.3 }, direction: 0, object: { distance: 25, cut: 35 }, speed: 5, spin: { forward: 0.4, side: 0 } },
    { id: 'cutdraw', from: { x: 0.3, y: 0.45 }, direction: 0, object: { distance: 15, cut: 35 }, speed: 4, spin: { forward: -0.9, side: 0 } },
    { id: 'side0', from: { x: 0.3, y: 0.4 }, direction: 90 * DEGREES, speed: 2.5, spin: { forward: 0, side: 0.95 } },
    { id: 'angle', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 2.5, spin: { forward: 0.3, side: 0 } },
    { id: 'running', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 2.5, spin: { forward: 0.3, side: 0.9 } },
    { id: 'check', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 2.5, spin: { forward: 0.3, side: -0.9 } },
    { id: 'anglehard', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 7, spin: { forward: 0.3, side: 0 } },
    { id: 'lag', from: { x: 0.4, y: 0.2 }, direction: 0, speed: 2.6, spin: { forward: 0.3, side: 0 } },
    { id: 'around', from: { x: 0.35, y: 0.1 }, direction: 32 * DEGREES, speed: 9, spin: { forward: 0.3, side: 0.6 } },
];

export interface PlacedTestShot {
    cueBall: { x: number; y: number };
    object: { x: number; y: number } | null;
    aimAt: { x: number; y: number };
}

/**
 * The balls of the test shot on the table.
 *
 * @param pockets the centres of the pockets: the table between them
 * @param radius the radius of the balls
 */
export function placeTestShot(shot: TestShot, pockets: readonly { x: number; y: number }[], radius: number): PlacedTestShot {
    const xs = pockets.map(pocket => pocket.x);
    const ys = pockets.map(pocket => pocket.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const cueBall = { x: x0 + (x1 - x0) * shot.from.x, y: y0 + (y1 - y0) * shot.from.y };
    const direction = { x: Math.sin(shot.direction), y: Math.cos(shot.direction) };
    const far = (shot.object?.distance ?? 20) * radius;
    const aimAt = { x: cueBall.x + far * direction.x, y: cueBall.y + far * direction.y };
    if (!shot.object) {
        return { cueBall, object: null, aimAt };
    }
    // the cue ball at aimAt touches the object ball, the line of the centres turned by the cut
    const angle = shot.direction + shot.object.cut * DEGREES;
    return { cueBall, object: { x: aimAt.x + 2 * radius * Math.sin(angle), y: aimAt.y + 2 * radius * Math.cos(angle) }, aimAt };
}

/** The power (% of the strongest shot of the game) of the speed (m/s) with the physics as it is tuned now */
export function testShotPower(speed: number, maxShotPower: number): number {
    return Math.min(100, speedToUnits(speed) / SHOT_POWER_TO_SPEED / maxShotPower * 100);
}

const STORAGE_KEY = 'snookr.physicsTuning';

/** The values kept from the last time (the ones known, numbers) */
export function loadTuning(storage: Pick<Storage, 'getItem'>): PhysicsTuning {
    const tuning: PhysicsTuning = { ...PHYSICS_PRESETS[0].tuning };
    try {
        const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
        TUNING_KNOBS.forEach(({ key, min, max }) => {
            const value = saved[key];
            if (typeof value === 'number' && value >= min && value <= max) {
                tuning[key] = value;
            }
        });
    } catch {
        // the defaults
    }
    return tuning;
}

export function saveTuning(storage: Pick<Storage, 'setItem'>, tuning: PhysicsTuning): void {
    storage.setItem(STORAGE_KEY, JSON.stringify(tuning));
}
