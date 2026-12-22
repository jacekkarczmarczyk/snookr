import type { Ball, BallCollection } from './ball';
import { BallSet } from './BallSet';
import { ShotLog } from './ShotLog';
import type { ShotEvent } from './ShotLog';

/**
 * What the player declared before the shot (pool): the called ball and pocket, a safety, a push out.
 */
export interface ShotCall<B extends Ball = Ball> {
    ball?: B;
    /** Index of the pocket of the table (the pocket of a pot event) */
    pocket?: number;
    safety?: boolean;
    pushOut?: boolean;
    /** Bank pool: the rails the called ball will hit, in order (PoolTableInfo.railOf) */
    rails?: number[];
}

/**
 * What happened in one step of the physics.
 */
export interface ShotFrame<B extends Ball = Ball> {
    /** The ball the cue ball hit first in this step, if any */
    getFirstTouched(): B | null;
    getBallsPotted(): BallCollection<B>;
    /** The events of the step, in order */
    getEvents(): readonly ShotEvent<B>[];
}

/**
 * The events of the shot as the rules read them.
 */
export type ReadonlyShotLog<B extends Ball = Ball> = Omit<ShotLog<B>, 'add' | 'track'>;

/**
 * The shot as the rules see it: the declaration, the first ball hit, the balls potted, the log of the events. The
 * rules only read it.
 */
export interface Shot<B extends Ball = Ball> {
    getCall(): ShotCall<B> | null;
    getFirstTouched(): B | null;
    getBallsPotted(): readonly B[];
    /** Balls the cue ball was touching before the shot */
    getTouchingBalls(): readonly B[];
    /** The touching ball the cue ball was played into (a foul) */
    getPushedBall(): B | null;
    /** All the events of the shot, in order */
    getLog(): ReadonlyShotLog<B>;
}

/**
 * Records the shot while the balls roll (the game and the simulation of a shot).
 */
export class ShotRecorder<B extends Ball = Ball> implements Shot<B> {
    private _call: ShotCall<B> | null = null;
    private _firstTouched: B | null = null;
    private readonly _ballsPotted = new BallSet<B>();
    private readonly _log = new ShotLog<B>();

    /**
     * @param _touchingBalls balls the cue ball was touching before the shot
     * @param _pushedBall the touching ball the cue ball was played into (a foul)
     */
    constructor(private readonly _touchingBalls: readonly B[] = [], private readonly _pushedBall: B | null = null) {
    }

    /**
     * @param balls the balls on the table after the step, for the reach of every ball
     */
    update(frame: ShotFrame<B>, balls?: BallCollection<B>): void {
        if (this._firstTouched === null) {
            this._firstTouched = frame.getFirstTouched();
        }

        this._ballsPotted.add(frame.getBallsPotted().map(ball => ball));
        this._log.add(frame.getEvents());
        if (balls) {
            this._log.track(balls);
        }
    }

    getLog(): ShotLog<B> {
        return this._log;
    }

    getFirstTouched(): B | null {
        return this._firstTouched;
    }

    getBallsPotted(): readonly B[] {
        return this._ballsPotted.toArray();
    }

    getCall(): ShotCall<B> | null {
        return this._call;
    }

    setCall(call: ShotCall<B> | null): void {
        this._call = call;
    }

    getTouchingBalls(): readonly B[] {
        return this._touchingBalls;
    }

    getPushedBall(): B | null {
        return this._pushedBall;
    }
}
