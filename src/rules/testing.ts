import type { Ball, BallColor, BallType, Position } from './ball';
import { BallSet } from './BallSet';
import type { PoolTableInfo } from './pool/pool';
import type { RulesContext } from './Ruleset';
import { ShotRecorder } from './Shot';
import type { ShotCall } from './Shot';
import type { ShotEvent } from './ShotLog';
import type { SnookerBallOn } from './snooker/ballOn';

/** Ball radius in the tests */
export const R = 1;

/** The balls on in snooker */
export const RED: SnookerBallOn = { kind: 'red' };
export const ANY_COLOR: SnookerBallOn = { kind: 'anyColor' };

export function colorOn(color: BallColor): SnookerBallOn {
    return { kind: 'color', color };
}

export function freeBallOn(color: BallColor): SnookerBallOn {
    return { kind: 'freeBall', color };
}

/**
 * A point of the tests (a direction too).
 */
export function position(x = 0, y = 0): Position {
    return { getX: () => x, getY: () => y };
}

/**
 * A ball of the tests: the rules only read the balls, the tests put them on the table and pot them.
 */
export class TestBall implements Ball {
    private potted = false;

    constructor(private readonly type: BallType, private place: Position, private readonly radius = R) {
    }

    getBallType(): BallType {
        return this.type;
    }

    getBallNumber(): number | null {
        return null;
    }

    getBallRadius(): number {
        return this.radius;
    }

    getPosition(): Position {
        return this.place;
    }

    setPosition(place: Position): this {
        this.place = place;
        return this;
    }

    isPotted(): boolean {
        return this.potted;
    }

    setPotted(potted = true): this {
        this.potted = potted;
        return this;
    }
}

/**
 * Helpers for the unit tests: balls in table units and shots described by their outcome.
 */
export function ball(type: BallType, x = 0, y = 0): TestBall {
    return new TestBall(type, position(x, y));
}

export function ballSet(...balls: TestBall[]): BallSet {
    return new BallSet(balls);
}

/**
 * What happened in a shot of the tests.
 */
export interface ShotSpec {
    firstTouched?: TestBall | null;
    potted?: TestBall[];
    touching?: TestBall[];
    pushed?: TestBall | null;
    /** The ball nominated before the shot (snooker) */
    nominated?: TestBall;
}

/**
 * Data of a played shot; potted balls are marked as potted.
 */
export function shot({ firstTouched = null, potted = [], touching = [], pushed = null, nominated }: ShotSpec = {}): ShotRecorder {
    const shotData = new ShotRecorder<Ball>(touching, pushed);
    potted.forEach(pottedBall => pottedBall.setPotted());
    shotData.update({ getFirstTouched: () => firstTouched, getBallsPotted: () => potted, getEvents: () => [] });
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
    first?: TestBall | null;
    potted?: TestBall[];
    /** Balls reaching a cushion after the contact: a ball, or a ball and the boundary element */
    rails?: (TestBall | [TestBall, number])[];
    /** Cushions the cue ball hits before the contact */
    railsBefore?: number[];
    pushed?: TestBall | null;
    call?: ShotCall;
    /** Pocket of every potted ball, or of each ball */
    pocket?: number | Map<TestBall, number>;
    /** Further contacts of balls after the first one */
    contacts?: [TestBall, TestBall][];
}

/**
 * A pool shot with its log: the cushions of the cue ball before the contact, the contact, further contacts,
 * the cushions, the pots.
 */
export function poolShot(cue: TestBall, { first = null, potted = [], rails = [], railsBefore = [], pushed = null, call, pocket = 0, contacts = [] }: PoolShot): ShotRecorder {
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
    const numbers = new Map<Ball, number>(balls.map((objectBall, index) => [objectBall, index + 1]));
    const numberOf = (objectBall: Ball): number => numbers.get(objectBall) ?? 0;
    const n = (ballNumber: number): TestBall => balls[ballNumber - 1];
    const context: RulesContext = { balls: ballSet(cue, ...balls), cueBall: cue, scores: [0, 0], random: () => 0 };
    return { cue, balls, n, numberOf, context };
}
