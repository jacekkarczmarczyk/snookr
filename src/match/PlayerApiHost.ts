import type { PenMark } from '../drawing/penPainter';
import type { FrameState, Shot, ShotCall, ShotOutcome } from '../rules';
import type { GameSnapshot } from './gameRecord';
import type { GameState } from './gameState';
import type { Point } from '../math/Point';
import type { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import type { TableShape } from '../table/tableShape';
import type { HeldCueBall, PlanOnTable, ThoughtOnTable } from '../table/GameRenderer';
import type { Vector } from '../math/Vector';

/**
 * What the API needs of the controller of the game (GameController gives it).
 */
export interface PlayerApiHost {
    /** The game on the table, null before a match */
    findGame(): Game | null;
    getGameState(): GameState;
    getFrameState(): FrameState | null;
    /** Puts the cue ball in hand there; false when the place is not allowed */
    placeCueBall(position: Point): boolean;
    setCall(call: ShotCall<TableBall> | null): void;
    /**
     * Shows the cue aimed at the point (null: as the mouse leaves it), the tip drawn back by pull ball radii; the ghost
     * ball where the cue ball first touches something (null: none, SNKR-159); with the ways of the balls when the player
     * only thinks about the shot
     */
    showAim(target: Point | null, pull?: number, ghost?: Point | null, thought?: ThoughtOnTable): void;
    /** Shows the cue ball in hand there, carried over the table (SNKR-162); it stays where it is. null: where it is */
    showCueBall(held: HeldCueBall | null): void;
    /** Draws the plan of the player at the table (null: none) */
    showPlan(plan: PlanOnTable | null): void;
    /** What the commentator draws at its words (SNKR-158), by the clock of performance.now() */
    showPen(marks: readonly PenMark[]): void;
    shotFired(data: { speed: Vector }): void;
    choose(index: number): void;
    extendShotClock(): void;
    gameCompleted(winner: number): void;
    onShotCompleted(listener: (shot: Shot, outcome: ShotOutcome<FrameState>, player: number) => void): void;
    onFrameCompleted(listener: (winner: number) => void): void;
    /** A match is about to start, the one before is over whatever its state; left out: not told */
    onMatchStarted?(listener: () => void): void;
    /** The game as it is now and set up from a snapshot (SNKR-61, a tool for the tests); left out: not offered */
    snapshot?(): GameSnapshot | null;
    restore?(snapshot: GameSnapshot): string | null;
    /** The game goes on on a table of the shape (that of a record), until the function given back is called */
    useTable(shape: TableShape): () => void;
    /** The balls for a test shot while the table is tried (SNKR-190), by their ids; left out: not offered */
    setUpTrial?(balls: readonly { id: number; x: number; y: number }[]): void;
}
