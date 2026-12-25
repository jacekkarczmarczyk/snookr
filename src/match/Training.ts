import { SNOOKER_BALL_COLORS } from '../drawing';
import { Point } from '../math/Point';
import { Vector } from '../math/Vector';
import type { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import type { BallPlace } from './gameRecord';
import type { GameState, TrainingState } from './gameState';

/** How far beyond the cushions a ball is taken off the table (its radii) */
const OFF_TABLE = 3;
/** Balls put as close as they go do not overlap by the rounding of the numbers (units of the table) */
const GAP = 1e-6;
/** How many times a ball is moved out of the way of another one before its place is given up */
const TRIES = 40;

/** What the training needs of the table of the game */
export interface TrainingTable {
    game(): Game;
    places(): BallPlace[];
    place(places: readonly BallPlace[]): void;
    /** The balls that roll stop at once, no aim is shown, a shot may be played */
    rest(): void;
    /** The mouse lets the cue go */
    dropCue(): void;
    repaint(): void;
}

/**
 * The nearest place to the target where the ball may lie: between the cushions, on no other ball and in no pocket; null:
 * none found around there.
 */
export function placeNear(game: Game, ball: TableBall, target: Point): Point | null {
    const surface = game.getTable().getPlayingSurface();
    const radius = ball.getBallRadius();
    const clamp = (at: Point): Point => Point.create(
        Math.min(surface.x1 - radius, Math.max(surface.x0 + radius, at.getX())),
        Math.min(surface.y1 - radius, Math.max(surface.y0 + radius, at.getY())),
    );
    const center = centerOf(game);
    const taken = [
        ...game.getBallSet().unpotted().not(ball).map(other => ({ at: other.getPosition(), reach: other.getBallRadius() + radius })),
        // a ball is potted when its centre is in the circle of the pocket
        ...game.getTablePots().getPots().map(pot => ({ at: pot.getCenter(), reach: pot.getRadius() })),
    ];
    let place = clamp(target);
    for (let attempt = 0; attempt < TRIES; attempt++) {
        const inTheWay = taken.find(({ at, reach }) => at.getDistance(place) < reach);
        if (!inTheWay) {
            return place;
        }
        const { at, reach } = inTheWay;
        const away = at.getDistance(place) > 0 ? at.createVectorTo(place) : at.getDistance(center) > 0 ? at.createVectorTo(center) : Vector.create(1, 0);
        place = clamp(at.translate(away.normalize(reach + GAP)));
    }
    return null;
}

function centerOf(game: Game): Point {
    const { x0, x1, y0, y1 } = game.getTable().getPlayingSurface();
    return Point.create((x0 + x1) / 2, (y0 + y1) / 2);
}

/**
 * The training (SNKR-225): a table without a match. The balls of the game are arranged with the mouse, taken off and put
 * back; the shots count for nothing and the balls stay where they stop; the layout set by hand comes back whenever it is
 * asked for.
 */
export class Training {
    /** What restore brings back */
    private layout: BallPlace[] = [];
    /** Before the shot that rolls: the cue ball comes back there from a pocket */
    private beforeShot: BallPlace[] = [];
    /** The balls have been moved by hand since the layout: with the next shot they are the layout */
    private touched = false;
    private held: { ball: TableBall; grip: Vector } | null = null;
    /** The mouse is over a ball that may be taken */
    private over = false;

    constructor(private readonly gameState: GameState, private readonly table: TrainingTable) {
    }

    private get state(): TrainingState | null {
        return this.gameState.training;
    }

    /** Begins with the cue ball alone on the table */
    start(): void {
        this.held = null;
        this.gameState.training = { arranging: true, off: [], canRestore: false };
        this.clear();
        this.layout = this.table.places();
        this.touched = false;
        this.state!.canRestore = false;
    }

    /** The mouse arranges the balls, or it plays */
    arrange(arranging: boolean): void {
        if (this.state) {
            this.release();
            this.over = false;
            this.state.arranging = arranging;
            this.table.dropCue();
        }
    }

    /** The hand shown at the pointer while the balls are arranged */
    hand(): 'over' | 'holds' | null {
        return this.held ? 'holds' : this.over ? 'over' : null;
    }

    /** The mouse takes the ball there */
    grab(at: Point): void {
        const ball = this.ballAt(at);
        this.held = ball ? { ball, grip: at.createVectorTo(ball.getPosition()) } : null;
    }

    /** The mouse takes the ball from beside the table */
    take(id: number): void {
        const ball = this.ballOf(id);
        this.held = ball ? { ball, grip: Vector.create() } : null;
    }

    /** The mouse is there now, with the ball it holds; one carried beyond the cushions is off the table */
    drag(at: Point): void {
        if (!this.held) {
            this.over = this.ballAt(at) !== undefined;
            return;
        }
        const { ball, grip } = this.held;
        const target = at.translate(grip);
        if (ball !== this.table.game().getCueBall() && this.isOffTable(target, ball)) {
            this.takeOff(ball);
        } else {
            this.move(ball, target);
        }
    }

    release(): void {
        this.held = null;
    }

    /** Puts the ball on the table as near the place as it goes, by default the middle; false: there is no place for it */
    put(id: number, at?: Point): boolean {
        const ball = this.ballOf(id);
        if (!ball) {
            return false;
        }
        if (at) {
            return this.move(ball, at);
        }
        const center = centerOf(this.table.game());
        const step = 2.5 * ball.getBallRadius();
        for (let ring = 0; ring < 8; ring++) {
            for (let turn = 0; turn < 8; turn++) {
                const angle = turn * Math.PI / 4;
                if (this.move(ball, center.translate(Vector.create(Math.cos(angle) * ring * step, Math.sin(angle) * ring * step)))) {
                    return true;
                }
            }
        }
        return false;
    }

    /** The cue ball alone on the table */
    clear(): void {
        this.keep();
        const cueBall = this.table.game().getCueBall();
        this.table.game().getBallSet().forEach(ball => ball === cueBall || ball.setPotted());
        this.changed();
    }

    /** All the balls as for the break */
    rack(): void {
        this.keep();
        this.table.game().resetGame();
        this.changed();
    }

    /** The layout exactly as it was before the shots; the balls that roll stop */
    restore(): void {
        if (!this.state?.canRestore) {
            return;
        }
        this.release();
        this.table.rest();
        this.table.place(this.layout);
        this.touched = false;
        this.state.canRestore = false;
        this.showOff();
        this.table.repaint();
    }

    shotFired(): void {
        if (!this.state) {
            return;
        }
        this.beforeShot = this.table.places();
        if (this.touched) {
            this.layout = this.beforeShot;
            this.touched = false;
        }
        this.state.canRestore = true;
    }

    /** The balls stay where they stopped, the potted ones are off the table; the cue ball is where it was struck */
    shotCompleted(): void {
        const game = this.table.game();
        const cueBall = game.getCueBall();
        if (cueBall.isPotted()) {
            const { x, y } = this.beforeShot[game.getBallSet().map(ball => ball).indexOf(cueBall)];
            cueBall.setPotted(false).setPosition(placeNear(game, cueBall, Point.create(x, y)) ?? cueBall.getInitialPosition());
        }
        this.showOff();
    }

    /** Before the whole table is changed: a layout not played yet is not lost, restore brings it back */
    private keep(): void {
        this.release();
        this.table.rest();
        if (!this.state!.canRestore) {
            this.layout = this.table.places();
            this.state!.canRestore = true;
        }
    }

    private move(ball: TableBall, target: Point): boolean {
        const place = placeNear(this.table.game(), ball, target);
        if (!place) {
            return false;
        }
        ball.setPotted(false).setPosition(place);
        this.changed();
        return true;
    }

    private takeOff(ball: TableBall): void {
        if (!ball.isPotted()) {
            ball.setPotted();
            this.changed();
        }
    }

    private changed(): void {
        this.touched = true;
        this.showOff();
        this.table.repaint();
    }

    /** The balls beside the table by their numbers (those of the set go as they were racked) */
    private showOff(): void {
        const game = this.table.game();
        const off = game.getBallSet().map((ball, id) => ({ ball, id })).filter(({ ball }) => ball.isPotted())
            .sort((one, other) => (one.ball.getBallNumber() ?? 0) - (other.ball.getBallNumber() ?? 0));
        if (off.map(({ id }) => id).join() !== this.state!.off.map(({ id }) => id).join()) {
            this.state!.off = off.map(({ ball, id }) => {
                const type = ball.getBallType();
                return { id, look: game.getBallLook()?.(ball) ?? { base: SNOOKER_BALL_COLORS[type === 'pool' ? 'white' : type], stripe: null, number: null } };
            });
        }
    }

    private ballOf(id: number): TableBall | undefined {
        return this.table.game().getBallSet().map(ball => ball)[id];
    }

    private ballAt(at: Point): TableBall | undefined {
        return this.table.game().getBallSet().unpotted().filter(ball => ball.getPosition().getDistance(at) <= ball.getBallRadius()).first();
    }

    private isOffTable(at: Point, ball: TableBall): boolean {
        const { x0, x1, y0, y1 } = this.table.game().getTable().getPlayingSurface();
        const margin = OFF_TABLE * ball.getBallRadius();
        return at.getX() < x0 - margin || at.getX() > x1 + margin || at.getY() < y0 - margin || at.getY() > y1 + margin;
    }
}
