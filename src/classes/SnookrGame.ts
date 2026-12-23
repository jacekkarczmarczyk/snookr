import { Point } from './Point';
import type { ResourceLoader } from './ResourceLoader';
import type { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrPhysics } from './SnookrPhysics';
import type { PhysicsSettings } from './SnookrPhysics';
import { isInRackArea, rackOrder, rackPlaces } from './snookrPoolTable';
import type { PoolLayout, RackSpec } from './snookrPoolTable';
import type { BallLookProvider } from './SnookrRenderer';
import { createSnookerRuleset } from './snookrSnookerGames';
import type { CueBallZone, FrameState, Ruleset } from '../rules';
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
    private _ruleset: Ruleset<FrameState, SnookrBall> = createSnookerRuleset();
    private _cueBallZone: CueBallZone = 'D';
    private _poolRack: RackSpec | null = null;
    private _ballLook: BallLookProvider | null = null;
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

    setRuleset(ruleset: Ruleset<FrameState, SnookrBall>): this {
        this._ruleset = ruleset;
        return this;
    }

    getRuleset(): Ruleset<FrameState, SnookrBall> {
        return this._ruleset;
    }

    /**
     * Pool: the rack, drawn again for every frame (the balls not fixed by the rules change places).
     */
    setPoolRack(rack: RackSpec | null): this {
        this._poolRack = rack;
        return this;
    }

    /**
     * How the balls look (pool numbers, red and yellow); null draws them as snooker balls.
     */
    setBallLook(ballLook: BallLookProvider | null): this {
        this._ballLook = ballLook;
        return this;
    }

    getBallLook(): BallLookProvider | null {
        return this._ballLook;
    }

    resetGame(): this {
        const layout = this.getTable().getPoolLayout();
        if (this._poolRack && layout) {
            const places = rackPlaces(this._poolRack, layout.footSpot, layout.objectBallRadius);
            const byNumber = new Map(this._ballSet.only('pool').map(ball => [ball.getBallNumber(), ball]));
            rackOrder(this._poolRack).forEach((ballNumber, index) => byNumber.get(ballNumber)?.setInitialPosition(places[index]));
        }
        this._ballSet.resetBallSet().forEach(ball => ball.randomizePosition(this.getBallRandomness()));
        return this;
    }

    /**
     * Where the cue ball in hand may be put (the rules say it for every shot). A cue ball standing outside of the
     * zone is moved into it; a potted one (pool rules leave it in the pocket) is put in it.
     */
    setCueBallZone(zone: CueBallZone): this {
        this._cueBallZone = zone;
        const cueBall = this.getCueBall();
        if (cueBall.isPotted()) {
            cueBall.setPotted(false).setPosition(this.findCueBallPlace(zone) ?? cueBall.getInitialPosition());
        } else if (!this.validateCueBallPosition(cueBall.getPosition())) {
            cueBall.setPosition(this.findCueBallPlace(zone) ?? cueBall.getPosition());
        }
        return this;
    }

    /**
     * Puts the balls back on the table (the cue ball last, in hand); balls still on the table are taken off first,
     * so that e.g. the cue ball does not stand in the way of the re-spotted black.
     */
    unpotBalls(balls: readonly SnookrBall[]): void {
        const ballsToUnpot = new SnookrBallSet([...balls]);
        ballsToUnpot.forEach(ball => ball.setPotted());
        ballsToUnpot.not('white').forEach(ballToUnpot => this.unpotBall(ballToUnpot));
        ballsToUnpot.only('white').forEach(ballToUnpot => this.unpotBall(ballToUnpot));
    }

    /**
     * 14.1 (WPA 7.2, 7.8): the potted object balls are racked again without the apex ball; all fifteen when the
     * fifteenth ball was potted too, or when both it and the cue ball are in the way of the rack. The fifteenth ball
     * in the way goes on the head spot (the centre spot when the cue ball stands there). The cue ball in the way is
     * spotted on the head spot (the centre spot) when the fifteenth ball is above the head string, otherwise it is in
     * hand above the head string. Returns whether the cue ball is in hand.
     */
    rerackPotted(): boolean {
        const layout = this.getTable().getPoolLayout();
        const rack = this._poolRack;
        if (!layout || !rack) {
            return false;
        }
        const cueBall = this.getCueBall();
        const objectBalls = this._ballSet.not(cueBall);
        const fifteenth = objectBalls.unpotted().first();
        const inTheWay = (ball: SnookrBall): boolean => isInRackArea(rack, layout.footSpot, layout.objectBallRadius, ball.getPosition(), ball.getBallRadius());
        const cueBallInTheWay = inTheWay(cueBall);
        const fifteenthInTheWay = !!fifteenth && inTheWay(fifteenth);
        const all = !fifteenth || (fifteenthInTheWay && cueBallInTheWay);

        // the order of the balls does not matter in 14.1 (WPA 7.2)
        const racked = (all ? objectBalls : objectBalls.filter(ball => ball.isPotted())).map(ball => ball);
        for (let index = racked.length - 1; index > 0; index--) {
            const other = Math.floor(Math.random() * (index + 1));
            [racked[index], racked[other]] = [racked[other], racked[index]];
        }
        const places = rackPlaces(rack, layout.footSpot, layout.objectBallRadius).slice(all ? 0 : 1);
        racked.forEach((ball, index) => ball.setPotted(false).setPosition(places[index]));

        const free = (position: Point, ball: SnookrBall): boolean => this._ballSet.isPositionFree(position, ball);
        if (fifteenth && fifteenthInTheWay && !all) {
            fifteenth.setPosition(free(layout.headSpot, fifteenth) ? layout.headSpot : layout.centerSpot);
        }
        if (!cueBallInTheWay) {
            return false;
        }
        if (fifteenth && !all && fifteenth.getPosition().getY() > layout.headStringY) {
            cueBall.setPosition(free(layout.headSpot, cueBall) ? layout.headSpot : layout.centerSpot);
            return false;
        }
        return true;
    }

    unpotBall(ballToUnpot: SnookrBall): void {
        const ballTypes = [ballToUnpot.getBallType(), 'black', 'pink', 'blue', 'brown', 'green', 'yellow'] as const;
        let newPosition: Point | undefined;
        const layout = this.getTable().getPoolLayout();

        if (layout) {
            newPosition = ballToUnpot === this._cueBall
                ? this.findCueBallPlace(layout.baulkY === null ? 'kitchen' : 'baulk', ballToUnpot)
                : this.findSpotPlace(layout, ballToUnpot);
            ballToUnpot.setPotted(false).setPosition(newPosition ?? ballToUnpot.getInitialPosition());
            return;
        }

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

    /**
     * WPA 1.5: on the long string as close as possible to the foot spot, between the foot spot and the foot rail;
     * when all of it is blocked, above the foot spot, as close as possible to it.
     */
    private findSpotPlace(layout: PoolLayout, ball: SnookrBall): Point | undefined {
        const step = 0.02;
        const x = layout.footSpot.getX();
        const r = ball.getBallRadius();
        const isFree = (y: number): boolean => this.getBallSet().isPositionFree(Point.create(x, y), ball);
        for (let y = layout.footSpot.getY(); y >= layout.y0 + r; y -= step) {
            if (isFree(y)) {
                return Point.create(x, y);
            }
        }
        for (let y = layout.footSpot.getY(); y <= layout.y1 - r; y += step) {
            if (isFree(y)) {
                return Point.create(x, y);
            }
        }
        return undefined;
    }

    /**
     * A free place for the cue ball in the zone: its home spot (the head spot, the middle of the baulk area), else
     * along the long string, else anywhere in the zone.
     */
    private findCueBallPlace(zone: CueBallZone, cueBall: SnookrBall = this.getCueBall()): Point | undefined {
        const table = this.getTable();
        const layout = table.getPoolLayout();
        const r = cueBall.getBallRadius();
        const fits = (position: Point): boolean => table.isInZone(position, zone, r) && this.getBallSet().isPositionFree(position, cueBall);
        if (!layout) {
            return undefined;
        }
        // heyball breaks from the point A or B, not from the middle
        const home = zone === 'breakEnds' && layout.breakEnds ? Point.create(layout.breakEnds.x1, layout.headStringY) : layout.cueBallHome;
        const candidates = [home];
        for (let d = 0.1; d < layout.y1 - layout.y0; d += 0.1) {
            candidates.push(Point.create(home.getX(), home.getY() + d), Point.create(home.getX(), home.getY() - d));
        }
        const found = candidates.find(fits);
        if (found) {
            return found;
        }
        for (let attempt = 0; attempt < 500; attempt++) {
            const position = Point.create(layout.x0 + Math.random() * (layout.x1 - layout.x0), layout.y0 + Math.random() * (layout.y1 - layout.y0));
            if (fits(position)) {
                return position;
            }
        }
        return undefined;
    }

    setCueBallPosition(position: Point): boolean {
        if (!this.validateCueBallPosition(position)) {
            return false;
        }
        this.getCueBall().setPosition(position);
        return true;
    }

    validateCueBallPosition(position: Point): boolean {
        return this.getTable().isInZone(position, this._cueBallZone, this.getCueBall().getBallRadius()) && this
            .getBallSet()
            .unpotted()
            .not(this.getCueBall())
            .map(ball => ball.getPosition().getDistance(position) >= ball.getBallRadius() + this.getCueBall().getBallRadius())
            .reduce((carry, item) => carry && item, true);
    }
}
