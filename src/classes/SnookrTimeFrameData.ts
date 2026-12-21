import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';

export class SnookrTimeFrameData {
    constructor(
        private readonly _firstTouched: SnookrBall | null,
        private readonly _ballsPotted: SnookrBallSet,
        private readonly _ballHitsBallPower: number,
    ) {
    }

    getFirstTouched(): SnookrBall | null {
        return this._firstTouched;
    }

    getBallsPotted(): SnookrBallSet {
        return this._ballsPotted;
    }

    getBallHitsBallPower(): number {
        return this._ballHitsBallPower;
    }
}
