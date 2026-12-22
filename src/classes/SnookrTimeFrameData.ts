import type { SnookrBall } from './SnookrBall';
import type { SnookrBallSet } from './SnookrBallSet';
import type { ShotEvent } from './SnookrShotLog';

export class SnookrTimeFrameData {
    constructor(
        private readonly _firstTouched: SnookrBall | null,
        private readonly _ballsPotted: SnookrBallSet,
        private readonly _ballHitsBallPower: number,
        private readonly _events: readonly ShotEvent[] = [],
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

    /**
     * The physics events of the frame, in order.
     */
    getEvents(): readonly ShotEvent[] {
        return this._events;
    }
}
