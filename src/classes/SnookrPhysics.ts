import type { SnookrBallSet } from './SnookrBallSet';
import { FlatPhysics } from './snookrFlatPhysics';
import type { SnookrTableBoundary } from './SnookrTableBoundary';
import type { SnookrTablePots } from './SnookrTablePots';
import type { SnookrTimeFrameData } from './SnookrTimeFrameData';

export interface PhysicsSettings {
    ballCollisionRatio: number;
    forwardSpinLinearSlowdownRatio: number;
    sideSpinLinearSlowdownRatio: number;
    slowdownBreaker: number;
    slowdownRatio: number;
    maxShotPower: number;
    forwardSpinScale: number;
    sideSpinScale: number;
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
            ballCollisionRatio: 0,
            forwardSpinLinearSlowdownRatio: 0.03,
            sideSpinLinearSlowdownRatio: 0.001,
            slowdownBreaker: 200,
            slowdownRatio: 0.99,
            maxShotPower: 5,
            forwardSpinScale: 0.5,
            sideSpinScale: 1 / 15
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
