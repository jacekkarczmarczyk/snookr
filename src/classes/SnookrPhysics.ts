import type { SnookrBallSet } from './SnookrBallSet';
import { FlatPhysics } from './snookrFlatPhysics';
import { SNOOKER_CUSHION_NOSE } from './snookrRealPhysics';
import type { SnookrTableBoundary } from './SnookrTableBoundary';
import type { SnookrTablePots } from './SnookrTablePots';
import type { SnookrTimeFrameData } from './SnookrTimeFrameData';

export interface PhysicsSettings {
    maxShotPower: number;
    /** The height of the nose of the cushions over the centre of the ball, in its radii */
    cushionNose: number;
}

export class SnookrPhysics {
    private settings!: PhysicsSettings;

    constructor(
        private readonly tableBoundary: SnookrTableBoundary,
        private readonly tablePots: SnookrTablePots,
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

    getTableBoundary(): SnookrTableBoundary {
        return this.tableBoundary;
    }

    getTablePots(): SnookrTablePots {
        return this.tablePots;
    }

    /**
     * One step of the physics on the balls (FlatPhysics): their positions, speeds, spins and pots after it, and what
     * happened in it.
     */
    recalculatePositions(ballSet: SnookrBallSet, frameLength: number): SnookrTimeFrameData {
        const balls = ballSet.map(ball => ball);
        const physics = new FlatPhysics(this, balls);
        physics.step(frameLength);
        physics.writeTo(balls);
        return physics.frameData(balls);
    }
}
