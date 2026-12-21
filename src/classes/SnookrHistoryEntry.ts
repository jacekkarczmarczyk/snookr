import type { BallData } from './SnookrGameStateManager';
import type { SnookrRule } from './SnookrRule';

export class SnookrHistoryEntry {
    private readonly _score: [number, number];

    constructor(private readonly _balls: BallData[], private readonly _rule: SnookrRule, score: [number, number]) {
        this._score = [score[0], score[1]];
    }

    getRule(): SnookrRule {
        return this._rule;
    }

    getBalls(): BallData[] {
        return this._balls;
    }

    getScore(): [number, number] {
        return this._score;
    }
}
