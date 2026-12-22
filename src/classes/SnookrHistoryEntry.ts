import type { BallData } from './SnookrGameStateManager';
import type { FrameState } from './SnookrRuleset';

export class SnookrHistoryEntry {
    private readonly _score: [number, number];

    constructor(private readonly _balls: BallData[], private readonly _state: FrameState, score: [number, number]) {
        this._score = [score[0], score[1]];
    }

    getState(): FrameState {
        return this._state;
    }

    getBalls(): BallData[] {
        return this._balls;
    }

    getScore(): [number, number] {
        return this._score;
    }
}
