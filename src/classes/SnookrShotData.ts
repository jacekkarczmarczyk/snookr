import { SnookrBallSet } from './SnookrBallSet';
import type { SnookrBall } from './SnookrBall';
import type { SnookrTimeFrameData } from './SnookrTimeFrameData';

export class SnookrShotData {
    private _firstTouched: SnookrBall | null = null;
    private readonly _ballsPotted = new SnookrBallSet();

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
}
