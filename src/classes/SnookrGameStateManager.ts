import type { Point } from './Point';
import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrHistory } from './SnookrHistory';
import { SnookrHistoryEntry } from './SnookrHistoryEntry';
import type { SnookrRule } from './SnookrRule';
import type { SnookrShotData } from './SnookrShotData';
import type { Vector } from './Vector';

export interface BallData {
    position: Point;
    speed: Vector;
    forwardSpin: Vector;
    sideSpin: number;
    potted: boolean;
}

export class SnookrGameStateManager {
    private readonly _history = new SnookrHistory();
    private _score: [number, number] = [0, 0];
    private _breakScore: [number, number] = [0, 0];
    private _rule: SnookrRule | null = null;
    private _canSetWhitePosition = true;

    constructor(private readonly _ballSet: SnookrBallSet) {
        this.reset();
    }

    reset(initialRule: SnookrRule | null = null): void {
        this._history.clear();
        this._score = [0, 0];
        this._breakScore = [0, 0];
        this._rule = initialRule;
        this._canSetWhitePosition = true;
    }

    getPlayer(): number {
        return this.getRuleOrFail().getPlayer();
    }

    getScore(): [number, number] {
        return this._score;
    }

    getBreakScore(): [number, number] {
        return this._breakScore;
    }

    getRule(): SnookrRule | null {
        return this._rule;
    }

    getRuleOrFail(): SnookrRule {
        if (!this._rule) {
            throw new Error('Rule is not set');
        }
        return this._rule;
    }

    canSetWhitePosition(): boolean {
        return this._canSetWhitePosition;
    }

    getBallSetData(): BallData[] {
        return this._ballSet.map(ball => ({
            position: ball.getPosition(),
            speed: ball.getSpeed(),
            forwardSpin: ball.getForwardSpin(),
            sideSpin: ball.getSideSpin(),
            potted: ball.isPotted()
        }));
    }

    setBallSetData(ballSetData: BallData[]): void {
        this._ballSet.forEach(function (ball, index) {
            ball.setPosition(ballSetData[index].position);
            ball.setSpeed(ballSetData[index].speed);
            ball.setForwardSpin(ballSetData[index].forwardSpin);
            ball.setSideSpin(ballSetData[index].sideSpin);
            ball.setPotted(ballSetData[index].potted);
        });
    }

    setResult(shotData: SnookrShotData): void {
        const rule = this.getRuleOrFail();
        this._score[rule.getPlayer()] += Math.max(0, rule.getPoints(shotData));
        this._score[1 - rule.getPlayer()] += Math.max(0, -rule.getPoints(shotData));

        if (rule.getPoints(shotData) <= 0) {
            this._breakScore = [0, 0];
        } else {
            this._breakScore[rule.getPlayer()] += Math.max(0, rule.getPoints(shotData));
            this._breakScore[1 - rule.getPlayer()] += Math.max(0, -rule.getPoints(shotData));
        }
    }

    setRule(rule: SnookrRule): this {
        this._rule = rule;
        return this;
    }

    pushState(): void {
        const historyEntry = new SnookrHistoryEntry(this.getBallSetData(), this.getRuleOrFail(), this._score);
        this._history.push(historyEntry);
    }

    /**
     * @todo Add canSetWhitePosition to historyEntry
     */
    popState(): void {
        const historyEntry = this._history.pop();
        if (!historyEntry) {
            return;
        }

        this._score = historyEntry.getScore();
        this._breakScore = [0, 0];
        this._rule = historyEntry.getRule();
        this.setBallSetData(historyEntry.getBalls());
    }

    /**
     * Puts the balls back where they were before the last shot (after a miss); the score stays.
     */
    restoreBallsBeforeShot(): void {
        const historyEntry = this._history.last();
        if (historyEntry) {
            this.setBallSetData(historyEntry.getBalls());
        }
    }

    canPopState(): boolean {
        return this._history.count() > 0;
    }
}
