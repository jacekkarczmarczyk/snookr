import type { TableBall } from './TableBall';
import type { TableBallSet } from './TableBallSet';
import type { ShotEvent } from '../rules';

export class TimeFrameData {
    constructor(
        private readonly _firstTouched: TableBall | null,
        private readonly _ballsPotted: TableBallSet,
        private readonly _ballHitsBallPower: number,
        private readonly _events: readonly ShotEvent<TableBall>[] = [],
    ) {
    }

    getFirstTouched(): TableBall | null {
        return this._firstTouched;
    }

    getBallsPotted(): TableBallSet {
        return this._ballsPotted;
    }

    getBallHitsBallPower(): number {
        return this._ballHitsBallPower;
    }

    /**
     * The physics events of the frame, in order.
     */
    getEvents(): readonly ShotEvent<TableBall>[] {
        return this._events;
    }
}
