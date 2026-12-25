import type { TableBallSet } from './TableBallSet';
import { FlatPhysics } from './flatPhysics';
import { SNOOKER_CUSHION_NOSE } from './realPhysics';
import type { TableBoundary } from './TableBoundary';
import type { TablePots } from './TablePots';
import type { TimeFrameData } from './TimeFrameData';

export interface PhysicsSettings {
    maxShotPower: number;
    /** The height of the nose of the cushions over the centre of the ball, in its radii */
    cushionNose: number;
}

export class Physics {
    private settings!: PhysicsSettings;

    constructor(
        private readonly tableBoundary: TableBoundary,
        private readonly tablePots: TablePots,
        settings: Partial<PhysicsSettings>,
    ) {
        this.setSettings(settings);
    }

    setSettings(settings: Partial<PhysicsSettings>): this {
        this.settings = Object.assign({}, {
            maxShotPower: 5,
            cushionNose: SNOOKER_CUSHION_NOSE,
        }, settings);
        return this;
    }

    getSetting<K extends keyof PhysicsSettings>(name: K): PhysicsSettings[K] {
        return this.settings[name];
    }

    getTableBoundary(): TableBoundary {
        return this.tableBoundary;
    }

    getTablePots(): TablePots {
        return this.tablePots;
    }

    /**
     * One step of the physics on the balls (FlatPhysics): their positions, speeds, spins and pots after it, and what
     * happened in it.
     */
    recalculatePositions(ballSet: TableBallSet, frameLength: number): TimeFrameData {
        const balls = ballSet.map(ball => ball);
        const physics = new FlatPhysics(this, balls);
        physics.step(frameLength);
        physics.writeTo(balls);
        return physics.frameData(balls);
    }
}
