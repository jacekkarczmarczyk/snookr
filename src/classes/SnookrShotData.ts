import { SnookrBallSet } from './SnookrBallSet';
import type { SnookrBall } from './SnookrBall';
import { SnookrShotLog } from './SnookrShotLog';
import type { SnookrTimeFrameData } from './SnookrTimeFrameData';

/**
 * What the player declared before the shot (pool): the called ball and pocket, a safety, a push out.
 */
export interface ShotCall {
    ball?: SnookrBall;
    /** Index in SnookrTablePots.getPots() */
    pocket?: number;
    safety?: boolean;
    pushOut?: boolean;
    /** Bank pool: the rails the called ball will hit, in order (PoolTableInfo.railOf) */
    rails?: number[];
}

export class SnookrShotData {
    private _call: ShotCall | null = null;
    private _firstTouched: SnookrBall | null = null;
    private readonly _ballsPotted = new SnookrBallSet();
    private _freeBallSnooker = false;
    private readonly _log = new SnookrShotLog();

    /**
     * @param _touchingBalls balls the cue ball was touching before the shot
     * @param _pushedBall the touching ball the cue ball was played into (a foul)
     */
    constructor(private readonly _touchingBalls: SnookrBall[] = [], private readonly _pushedBall: SnookrBall | null = null) {
    }

    /**
     * @param balls the balls on the table after the frame, for the reach of every ball
     */
    update(timeFrameData: SnookrTimeFrameData, balls?: SnookrBallSet): void {
        if (this._firstTouched === null) {
            this._firstTouched = timeFrameData.getFirstTouched();
        }

        this._ballsPotted.add(timeFrameData.getBallsPotted());
        this._log.add(timeFrameData.getEvents());
        if (balls) {
            this._log.track(balls);
        }
    }

    /**
     * All the events of the shot, in order.
     */
    getLog(): SnookrShotLog {
        return this._log;
    }

    getFirstTouched(): SnookrBall | null {
        return this._firstTouched;
    }

    getBallsPotted(): SnookrBallSet {
        return this._ballsPotted;
    }

    getCall(): ShotCall | null {
        return this._call;
    }

    setCall(call: ShotCall | null): void {
        this._call = call;
    }

    getTouchingBalls(): SnookrBall[] {
        return this._touchingBalls;
    }

    getPushedBall(): SnookrBall | null {
        return this._pushedBall;
    }

    /**
     * The cue ball played away from a touching ball on and hit no ball: that counts as hitting the ball on.
     */
    playedAwayFrom(ball: SnookrBall): void {
        if (this._firstTouched === null) {
            this._firstTouched = ball;
        }
    }

    /**
     * After a free ball (and in Six Reds Snooker after a red) the opponent was left snookered by the nominated ball
     * (a foul).
     */
    isFreeBallSnooker(): boolean {
        return this._freeBallSnooker;
    }

    setFreeBallSnooker(freeBallSnooker: boolean): void {
        this._freeBallSnooker = freeBallSnooker;
    }
}
