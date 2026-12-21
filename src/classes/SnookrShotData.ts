import { SnookrBallSet } from './SnookrBallSet';
import type { SnookrBall } from './SnookrBall';
import type { SnookrTimeFrameData } from './SnookrTimeFrameData';

export class SnookrShotData {
    private _firstTouched: SnookrBall | null = null;
    private readonly _ballsPotted = new SnookrBallSet();
    private _freeBallSnooker = false;

    /**
     * @param _touchingBalls balls the cue ball was touching before the shot
     * @param _pushedBall the touching ball the cue ball was played into (a foul)
     */
    constructor(private readonly _touchingBalls: SnookrBall[] = [], private readonly _pushedBall: SnookrBall | null = null) {
    }

    update(timeFrameData: SnookrTimeFrameData): void {
        if (this._firstTouched === null) {
            this._firstTouched = timeFrameData.getFirstTouched();
        }

        this._ballsPotted.add(timeFrameData.getBallsPotted());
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
