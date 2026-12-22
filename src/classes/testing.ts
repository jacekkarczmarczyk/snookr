import { Point } from './Point';
import { SnookrBall } from './SnookrBall';
import type { BallType } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import type { RulesContext } from './SnookrRuleset';
import { SnookrShotData } from './SnookrShotData';
import type { ShotCall } from './SnookrShotData';
import type { ShotEvent } from './SnookrShotLog';
import { SnookrTimeFrameData } from './SnookrTimeFrameData';
import type { PoolTableInfo } from './snookrPool';

/** Ball radius in the tests */
export const R = 1;

/**
 * Helpers for the unit tests: balls in table units and shots described by their outcome.
 */
export function ball(type: BallType, x = 0, y = 0): SnookrBall {
    return SnookrBall.create(R, type, Point.create(x, y));
}

export function ballSet(...balls: SnookrBall[]): SnookrBallSet {
    return new SnookrBallSet(balls);
}

export interface ShotOutcome {
    firstTouched?: SnookrBall | null;
    potted?: SnookrBall[];
    touching?: SnookrBall[];
    pushed?: SnookrBall | null;
    /** The ball nominated before the shot (snooker) */
    nominated?: SnookrBall;
}

/**
 * Data of a played shot; potted balls are marked as potted.
 */
export function shot({ firstTouched = null, potted = [], touching = [], pushed = null, nominated }: ShotOutcome = {}): SnookrShotData {
    const shotData = new SnookrShotData(touching, pushed);
    potted.forEach(pottedBall => pottedBall.setPotted());
    shotData.update(new SnookrTimeFrameData(firstTouched, new SnookrBallSet(potted), 0));
    if (nominated) {
        shotData.setCall({ ball: nominated });
    }
    return shotData;
}

/**
 * Pool table 100 x 200 for the rules: the head cushion at y = 0, the centre line at y = 100, the left half x < 50.
 * The boundary elements 0-5 are the rails 0-5, the others are pocket jaws; the foot pockets are 4 (left) and
 * 5 (right); no rail counts as next to a pocket unless set in railsNextTo.
 */
export function poolTable(railsNextTo: Record<number, number[]> = {}): PoolTableInfo {
    return {
        along: point => point.getY(),
        length: 200,
        isLeftSide: point => point.getX() < 50,
        railOf: element => element <= 5 ? element : null,
        railsNextTo: pocket => railsNextTo[pocket] ?? [],
        footPockets: [4, 5],
    };
}

export interface PoolShot {
    first?: SnookrBall | null;
    potted?: SnookrBall[];
    /** Balls reaching a cushion after the contact: a ball, or a ball and the boundary element */
    rails?: (SnookrBall | [SnookrBall, number])[];
    /** Cushions the cue ball hits before the contact */
    railsBefore?: number[];
    pushed?: SnookrBall | null;
    call?: ShotCall;
    /** Pocket of every potted ball, or of each ball */
    pocket?: number | Map<SnookrBall, number>;
    /** Further contacts of balls after the first one */
    contacts?: [SnookrBall, SnookrBall][];
}

/**
 * A pool shot with its log: the cushions of the cue ball before the contact, the contact, further contacts,
 * the cushions, the pots.
 */
export function poolShot(cue: SnookrBall, { first = null, potted = [], rails = [], railsBefore = [], pushed = null, call, pocket = 0, contacts = [] }: PoolShot): SnookrShotData {
    const shotData = shot({ firstTouched: first, potted, pushed, touching: pushed ? [pushed] : [] });
    const at = cue.getPosition();
    const events: ShotEvent[] = [
        ...railsBefore.map((element): ShotEvent => ({ type: 'cushion', ball: cue, element, position: at })),
        ...(first ? [{ type: 'balls' as const, ball1: cue, ball2: first, position1: at, position2: at }] : []),
        ...contacts.map(([ball1, ball2]): ShotEvent => ({ type: 'balls', ball1, ball2, position1: at, position2: at })),
        ...rails.map((rail): ShotEvent => {
            const [railBall, element] = Array.isArray(rail) ? rail : [rail, 0];
            return { type: 'cushion', ball: railBall, element, position: at };
        }),
        ...potted.map((pottedBall): ShotEvent => ({ type: 'pot', ball: pottedBall, pot: pocket instanceof Map ? pocket.get(pottedBall) ?? 0 : pocket })),
    ];
    shotData.getLog().add(events);
    shotData.setCall(call ?? null);
    return shotData;
}

/**
 * Object balls 1-n in a row at the given distance from the head cushion, the cue ball near the head cushion,
 * and the mapping of the balls to their numbers.
 */
export function poolBalls(count: number, y = 50) {
    const cue = ball('white', 50, 20);
    const balls = Array.from({ length: count }, (_, index) => ball(index + 1 <= 7 ? 'red' : index + 1 === 8 ? 'black' : 'yellow', 5 + 6 * index, y));
    const numbers = new Map<SnookrBall, number>(balls.map((objectBall, index) => [objectBall, index + 1]));
    const numberOf = (objectBall: SnookrBall): number => numbers.get(objectBall) ?? 0;
    const n = (ballNumber: number): SnookrBall => balls[ballNumber - 1];
    const context: RulesContext = { balls: ballSet(cue, ...balls), cueBall: cue, scores: [0, 0], names: ['Ala', 'Ola'] };
    return { cue, balls, n, numberOf, context };
}
