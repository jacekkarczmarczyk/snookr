import { DEFAULT_TUNING, SHOT_POWER_TO_SPEED, speedToUnits } from './snookrRealPhysics';
import type { PhysicsTuning } from './snookrRealPhysics';

/**
 * The tool to choose the physics by eye (SNKR-4, the dev build): the values to move, the sets to try and the shots to
 * compare them on. In Polish only: it is not a part of the game.
 */

export interface TuningKnob {
    key: keyof PhysicsTuning;
    label: string;
    hint: string;
    min: number;
    max: number;
    step: number;
}

export const TUNING_KNOBS: readonly TuningKnob[] = [
    { key: 'timeScale', label: 'Tempo', hint: 'ile razy szybciej niż na prawdziwym stole; tory te same', min: 1, max: 3, step: 0.1 },
    { key: 'rollingResistance', label: 'Opór toczenia', hint: 'mniej: szybsze sukno, bile toczą się dłużej', min: 0.004, max: 0.02, step: 0.0005 },
    { key: 'slidingFriction', label: 'Tarcie ślizgu', hint: 'mniej: bila dłużej się ślizga, rotacja działa dalej, łuki są szersze', min: 0.1, max: 0.5, step: 0.01 },
    { key: 'sideSpinLoss', label: 'Gaśnięcie bocznej', hint: 'mniej: boczna zostaje na dalsze bandy', min: 2, max: 25, step: 0.5 },
    { key: 'maxTipOffset', label: 'Maks. rotacja', hint: 'jak daleko od środka bili może trafić kij (w promieniach)', min: 0.3, max: 0.7, step: 0.01 },
    { key: 'maxShotSpeed', label: 'Maks. siła (m/s)', hint: 'prędkość białej po najmocniejszym uderzeniu w snookerze', min: 6, max: 15, step: 0.5 },
    { key: 'ballRestitution', label: 'Sprężystość bil', hint: 'więcej: biała po pełnym trafieniu staje dokładniej', min: 0.85, max: 1, step: 0.005 },
    { key: 'ballFrictionScale', label: 'Tarcie bil (throw)', hint: '1 jak w pomiarach, 0 bez odchylania bili', min: 0, max: 2, step: 0.05 },
    { key: 'cushionRestitution', label: 'Sprężystość band', hint: 'więcej: żywsze bandy', min: 0.7, max: 1, step: 0.005 },
    { key: 'cushionFriction', label: 'Tarcie band', hint: 'więcej: boczna mocniej zmienia kąt odbicia', min: 0, max: 0.6, step: 0.01 },
    { key: 'cushionSpeedLoss', label: 'Strata band przy sile', hint: 'o ile maleje sprężystość band na każdy m/s ponad 2,5', min: 0, max: 0.12, step: 0.005 },
];

export interface PhysicsPreset {
    id: string;
    name: string;
    about: string;
    tuning: Readonly<PhysicsTuning>;
}

const preset = (id: string, name: string, about: string, values: Partial<PhysicsTuning>): PhysicsPreset => ({ id, name, about, tuning: { ...DEFAULT_TUNING, ...values } });

export const PHYSICS_PRESETS: readonly PhysicsPreset[] = [
    preset('balanced', 'Wyważony', 'Wartości ze środka realnych zakresów, tempo trochę szybsze niż w realu.', { timeScale: 1.7 }),
    preset('tv', 'Stół turniejowy', 'Nowe, szybkie sukno i żywe bandy. Bile toczą się długo, boczna trzyma się dłużej.', { timeScale: 1.5, rollingResistance: 0.0075, slidingFriction: 0.18, sideSpinLoss: 9, ballRestitution: 0.965, cushionRestitution: 0.99, cushionFriction: 0.26, cushionSpeedLoss: 0.035 }),
    preset('club', 'Stół klubowy', 'Wolniejsze, zużyte sukno i twardsze bandy. Bile szybciej stają, pozycja jest łatwiejsza.', { timeScale: 1.7, rollingResistance: 0.0135, slidingFriction: 0.24, sideSpinLoss: 13, ballRestitution: 0.94, cushionRestitution: 0.9, cushionFriction: 0.32, cushionSpeedLoss: 0.06 }),
    preset('spin', 'Efektowny', 'Więcej rotacji niż w realu: dłuższy powrót, szersze łuki, boczna mocno skręca na bandach.', { timeScale: 1.8, rollingResistance: 0.009, slidingFriction: 0.15, sideSpinLoss: 6, maxTipOffset: 0.6, cushionFriction: 0.4 }),
];

/** Radians: 0 along the table (y grows), π/2 across it (x grows) */
type Direction = number;

export interface TestShot {
    id: string;
    name: string;
    /** What to look at */
    look: string;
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
    { id: 'stop', name: 'Stop', look: 'Pełne trafienie z bliska, bez rotacji: biała ma prawie stanąć.', from: { x: 0.4, y: 0.45 }, direction: 25 * DEGREES, object: { distance: 10, cut: 0 }, speed: 2.5, spin: { forward: 0, side: 0 } },
    { id: 'follow', name: 'Górna', look: 'Biała na chwilę przystaje, potem rusza za bilą.', from: { x: 0.4, y: 0.3 }, direction: 25 * DEGREES, object: { distance: 10, cut: 0 }, speed: 2.5, spin: { forward: 0.8, side: 0 } },
    { id: 'draw', name: 'Dolna', look: 'Biała wraca, najpierw wolno, potem przyspiesza.', from: { x: 0.75, y: 0.55 }, direction: 25 * DEGREES, object: { distance: 10, cut: 0 }, speed: 3, spin: { forward: -0.9, side: 0 } },
    { id: 'drawfar', name: 'Dolna z daleka', look: 'Ta sama rotacja, ale na dystansie słabnie.', from: { x: 0.45, y: 0.3 }, direction: 25 * DEGREES, object: { distance: 45, cut: 0 }, speed: 3.5, spin: { forward: -0.9, side: 0 } },
    { id: 'cutsoft', name: 'Cięcie wolno', look: 'Biała rusza po stycznej i od razu zakręca, na ok. 30° od linii uderzenia.', from: { x: 0.3, y: 0.3 }, direction: 0, object: { distance: 25, cut: 35 }, speed: 1.5, spin: { forward: 0.4, side: 0 } },
    { id: 'cuthard', name: 'Cięcie mocno', look: 'Ten sam układ: łuk zaczyna się dużo dalej.', from: { x: 0.3, y: 0.3 }, direction: 0, object: { distance: 25, cut: 35 }, speed: 5, spin: { forward: 0.4, side: 0 } },
    { id: 'cutdraw', name: 'Cięcie z dolną', look: 'Biała po stycznej, potem łuk do tyłu.', from: { x: 0.3, y: 0.45 }, direction: 0, object: { distance: 15, cut: 35 }, speed: 4, spin: { forward: -0.9, side: 0 } },
    { id: 'side0', name: 'Prosto w bandę, pełna boczna', look: 'Biała nie wraca po linii, tylko odchodzi w stronę bocznej.', from: { x: 0.3, y: 0.4 }, direction: 90 * DEGREES, speed: 2.5, spin: { forward: 0, side: 0.95 } },
    { id: 'angle', name: 'Banda 45°, bez bocznej', look: 'Punkt odniesienia dla dwóch następnych.', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 2.5, spin: { forward: 0.3, side: 0 } },
    { id: 'running', name: 'Banda 45°, boczna zgodna', look: 'Odbicie szersze i żywsze.', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 2.5, spin: { forward: 0.3, side: 0.9 } },
    { id: 'check', name: 'Banda 45°, boczna przeciwna', look: 'Odbicie krótsze i wolniejsze.', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 2.5, spin: { forward: 0.3, side: -0.9 } },
    { id: 'anglehard', name: 'Banda 45° mocno', look: 'Wychodzi krócej niż wolna, szeroki łuk za bandą.', from: { x: 0.3, y: 0.38 }, direction: 45 * DEGREES, speed: 7, spin: { forward: 0.3, side: 0 } },
    { id: 'lag', name: 'Wzdłuż stołu i z powrotem', look: 'Naturalność toczenia: hamowanie i ostatni metr.', from: { x: 0.4, y: 0.2 }, direction: 0, speed: 2.6, spin: { forward: 0.3, side: 0 } },
    { id: 'around', name: 'Dookoła stołu', look: 'Mocno po kilku bandach: ile zostaje prędkości i bocznej.', from: { x: 0.35, y: 0.1 }, direction: 32 * DEGREES, speed: 9, spin: { forward: 0.3, side: 0.6 } },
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
