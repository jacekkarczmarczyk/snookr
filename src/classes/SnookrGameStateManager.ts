import type { Point } from './Point';
import type { SnookrBallSet } from './SnookrBallSet';
import { SnookrHistory } from './SnookrHistory';
import { SnookrHistoryEntry } from './SnookrHistoryEntry';
import type { FrameState } from '../rules';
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
    private _state: FrameState | null = null;
    private _canSetWhitePosition = true;

    constructor(private readonly _ballSet: SnookrBallSet) {
        this.reset();
    }

    reset(initialState: FrameState | null = null): void {
        this._history.clear();
        this._score = [0, 0];
        this._breakScore = [0, 0];
        this._state = initialState;
        this._canSetWhitePosition = true;
    }

    getPlayer(): number {
        return this.getStateOrFail().player;
    }

    getScore(): [number, number] {
        return this._score;
    }

    getBreakScore(): [number, number] {
        return this._breakScore;
    }

    getState(): FrameState | null {
        return this._state;
    }

    getStateOrFail(): FrameState {
        if (!this._state) {
            throw new Error('Frame state is not set');
        }
        return this._state;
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

    /**
     * Points of the shot of the player at the table; the break goes on while the player scores.
     */
    setResult(points: [number, number]): void {
        const player = this.getPlayer();
        this._score[0] += points[0];
        this._score[1] += points[1];

        if (points[player] <= 0) {
            this._breakScore = [0, 0];
        } else {
            this._breakScore[player] += points[player];
        }
    }

    /**
     * The frame set up as it was somewhere else (a record, a position given for a test): no history to undo.
     */
    restore(state: FrameState, score: [number, number], breakScore: [number, number]): void {
        this._history.clear();
        this._state = state;
        this._score = [score[0], score[1]];
        this._breakScore = [breakScore[0], breakScore[1]];
        this._canSetWhitePosition = true;
    }

    setState(state: FrameState): this {
        this._state = state;
        return this;
    }

    pushState(): void {
        const historyEntry = new SnookrHistoryEntry(this.getBallSetData(), this.getStateOrFail(), this._score);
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
        this._state = historyEntry.getState();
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
