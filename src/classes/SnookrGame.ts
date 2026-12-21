import { Point } from './Point';
import type { ResourceLoader } from './ResourceLoader';
import type { BallColor, SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrPhysics } from './SnookrPhysics';
import type { PhysicsSettings } from './SnookrPhysics';
import type { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrTable } from './SnookrTable';
import { SnookrTableBoundary } from './SnookrTableBoundary';
import type { SnookrTableBoundaryPoint } from './SnookrTableBoundaryPoint';
import type { SnookrTablePot } from './SnookrTablePot';
import { SnookrTablePots } from './SnookrTablePots';
import { Vector } from './Vector';

export class SnookrGame {
    private readonly _physicsSettings: Partial<PhysicsSettings> = {};
    private _ballRandomness = 0;
    private _tableWidth = 0;
    private _tableLength = 0;
    private _dCenter = Point.create();
    private _dRadius = 0;
    private readonly _tableBoundary = new SnookrTableBoundary();
    private readonly _tablePots = new SnookrTablePots();
    private readonly _ballSet = new SnookrBallSet();
    private _cueBall: SnookrBall | null = null;
    private _resourceLoader: ResourceLoader | null = null;
    private readonly _table: SnookrTable;
    private readonly _physics: SnookrPhysics;

    constructor() {
        this._table = new SnookrTable(this.getTableWidth(), this.getTableLength(), this.getTableBoundary(), this.getTablePots(), this.getDCenter(), this.getDRadius());
        this._physics = new SnookrPhysics(this.getTableBoundary(), this.getTablePots(), this.getPhysicsSettings());
    }

    setPhysicsSettings(physicsSettings: Partial<PhysicsSettings>): this {
        this._physics.setSettings(physicsSettings);
        return this;
    }

    getPhysicsSettings(): Partial<PhysicsSettings> {
        return this._physicsSettings;
    }

    setBallRandomness(ballRandomness: number): this {
        this._ballRandomness = ballRandomness;
        return this;
    }

    getBallRandomness(): number {
        return this._ballRandomness;
    }

    setTableSize(width: number, length: number): this {
        this._tableWidth = width;
        this._tableLength = length;
        this._table.setTableWidth(width);
        this._table.setTableLength(length);
        return this;
    }

    getTableWidth(): number {
        return this._tableWidth;
    }

    getTableLength(): number {
        return this._tableLength;
    }

    setDCenter(center: Point): this {
        this._dCenter = center;
        this._table.setDCenter(center);
        return this;
    }

    getDCenter(): Point {
        return this._dCenter;
    }

    setDRadius(radius: number): this {
        this._dRadius = radius;
        this._table.setDRadius(radius);
        return this;
    }

    getDRadius(): number {
        return this._dRadius;
    }

    setTableBoundaryPoints(tableBoundaryPoints: SnookrTableBoundaryPoint[]): this {
        this._tableBoundary.setBoundaryPoints(tableBoundaryPoints);
        return this;
    }

    getTableBoundary(): SnookrTableBoundary {
        return this._tableBoundary;
    }

    setTablePots(tablePots: SnookrTablePot[]): this {
        this._tablePots.setPots(tablePots);
        return this;
    }

    getTablePots(): SnookrTablePots {
        return this._tablePots;
    }

    setBallSet(ballSet: SnookrBallSet): this {
        this._ballSet.import(ballSet);
        this._cueBall = ballSet.first('white') ?? null;
        return this;
    }

    getBallSet(): SnookrBallSet {
        return this._ballSet;
    }

    getCueBall(): SnookrBall {
        if (!this._cueBall) {
            throw new Error('Cue ball is not set');
        }
        return this._cueBall;
    }

    setResourceLoader(resourceLoader: ResourceLoader): this {
        this._resourceLoader = resourceLoader;
        return this;
    }

    getResourceLoader(): ResourceLoader | null {
        return this._resourceLoader;
    }

    getPhysics(): SnookrPhysics {
        return this._physics;
    }

    getTable(): SnookrTable {
        return this._table;
    }

    /**
     * The frame starts with a red; a game without reds (e.g. the black ball game) starts with the lowest colour on
     * the table.
     */
    getInitialRule(player: number): SnookrRule {
        if (this._ballSet.only('red').count()) {
            return new SnookrRuleExpectingRed(player);
        }

        const colors: BallColor[] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];
        const color = colors.find(color => this._ballSet.only(color).count()) ?? 'black';
        return new SnookrRuleExpectingColor(player, color);
    }

    resetGame(): this {
        this._ballSet.resetBallSet().forEach(ball => ball.randomizePosition(this.getBallRandomness()));
        return this;
    }

    /**
     * Re-spotted black after a tie: the black back on its spot, the cue ball in hand in the D.
     */
    respotBlack(): void {
        const black = this.getBallSet().first('black');
        const cueBall = this.getCueBall();
        if (!black || !cueBall) {
            return;
        }
        black.setPotted(false).setPosition(black.getInitialPosition());
        cueBall.setPotted(true);
        this.unpotBall(cueBall);
    }

    unpotBalls(ballsToUnpot: SnookrBallSet): void {
        ballsToUnpot.not('white').forEach(ballToUnpot => this.unpotBall(ballToUnpot));
        ballsToUnpot.only('white').forEach(ballToUnpot => this.unpotBall(ballToUnpot));
    }

    unpotBall(ballToUnpot: SnookrBall): void {
        const ballTypes = [ballToUnpot.getBallType(), 'black', 'pink', 'blue', 'brown', 'green', 'yellow'] as const;
        let newPosition: Point | undefined;

        if (ballToUnpot.getBallType() === 'white') {
            const bulkCenter = this.getTable().getDCenter();
            const bulkR = this.getTable().getDRadius();
            do {
                const alpha = Math.random() * Math.PI;
                newPosition = bulkCenter.translate(Vector.create(Math.random() * bulkR).rotate(alpha));
            } while (!this.getBallSet().isPositionFree(newPosition, ballToUnpot));
        } else {
            for (const nextBallType of ballTypes) {
                if (newPosition) {
                    break;
                }
                const nextColorPosition = this.getBallSet().only(nextBallType).first()!.getInitialPosition();
                if (this.getBallSet().isPositionFree(nextColorPosition, ballToUnpot)) {
                    newPosition = nextColorPosition;
                }
            }

            if (!newPosition) {
                let position = ballToUnpot.getInitialPosition();
                do {
                    position = position.translate(Vector.create(0, -0.1));
                } while (!this.getBallSet().isPositionFree(position, ballToUnpot) && position.getY() > ballToUnpot.getBallRadius());
                do {
                    position = position.translate(Vector.create(0, 0.1));
                } while (!this.getBallSet().isPositionFree(position, ballToUnpot));
                newPosition = position;
            }
        }

        ballToUnpot.setPotted(false).setPosition(newPosition);
    }

    setCueBallPosition(position: Point): boolean {
        if (!this.getBallSet().isPositionFree(position, this.getCueBall())) {
            return false;
        }
        if (!this.getTable().isInDArea(position)) {
            return false;
        }
        this.getCueBall().setPosition(position);
        return true;
    }

    validateCueBallPosition(position: Point): boolean {
        return this.getTable().isInDArea(position) && this
            .getBallSet()
            .unpotted()
            .not(this.getCueBall())
            .map(ball => ball.getPosition().getDistance(position) >= ball.getBallRadius() + this.getCueBall().getBallRadius())
            .reduce((carry, item) => carry && item, true);
    }
}
