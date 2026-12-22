import { SnookrBallSet } from './SnookrBallSet';
import type { SnookrBall } from './SnookrBall';
import { SnookrShotLog } from './SnookrShotLog';
import type { SnookrTimeFrameData } from './SnookrTimeFrameData';

export class SnookrShotData {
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
     * After a free ball the opponent was left snookered by the nominated ball (a foul).
     */
    isFreeBallSnooker(): boolean {
        return this._freeBallSnooker;
    }

    setFreeBallSnooker(freeBallSnooker: boolean): void {
        this._freeBallSnooker = freeBallSnooker;
    }
}
