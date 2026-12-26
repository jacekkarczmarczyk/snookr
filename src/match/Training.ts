import { SNOOKER_BALL_COLORS } from '../drawing';
import type { BallLook } from '../drawing';
import { Point } from '../math/Point';
import { Vector } from '../math/Vector';
import type { PhysicsTuning } from '../physics/realPhysics';
import type { TableBall } from '../physics/TableBall';
import { serializeTable } from '../shots/thoughtWays';
import type { Game } from '../table/Game';
import { snapshotOrder } from './gameRecord';
import type { BallPlace } from './gameRecord';
import type { GameState, TrainingState } from './gameState';
import { forgetTraining, loadTraining, saveTraining } from './trainingStore';
import type { TrainingStep as Step } from './trainingStore';

/** How far beyond the cushions a ball is taken off the table (its radii) */
const OFF_TABLE = 3;
/** Balls put as close as they go do not overlap by the rounding of the numbers (units of the table) */
const GAP = 1e-6;
/** How far from the centre of a ball or a pocket a click still points at it (its radii) */
const POINTED_BALL = 1.3;
const POINTED_POCKET = 1.5;
/** How many times a ball is moved out of the way of another one before its place is given up */
const TRIES = 40;

type PocketOfTable = ReturnType<typeof serializeTable>['pockets'][number];

/** A shot as it was struck: what plays it again exactly */
export interface StruckShot {
    /** All the balls just before it, in the order of the ball set */
    balls: BallPlace[];
    speed: { x: number; y: number };
    forward: number;
    side: number;
    tuning: PhysicsTuning;
}

/** What the training needs of the table of the game */
export interface TrainingTable {
    game(): Game;
    places(): BallPlace[];
    place(places: readonly BallPlace[]): void;
    /** The balls that roll stop at once, no aim is shown, a shot may be played */
    rest(): void;
    repaint(): void;
    /** What Claude has drawn goes out: the balls lie another way */
    wipe(): void;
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
 * The training (SNKR-225): a table without a match. The mouse on a ball moves it, anywhere else it plays; the balls are taken
 * off and put back; the shots count for nothing and the balls stay where they stop; the layout set by hand comes back
 * whenever it is asked for.
 */
export class Training {
    /** What restore brings back */
    private layout: BallPlace[] = [];
    /** The shots and the changes made by hand to be taken back, in the order they were done */
    private steps: readonly Step[] = [];
    /** What was taken back, the last one at the end: the training before that */
    private undone: readonly Step[] = [];
    /** The balls have been moved by hand since the layout: with the next shot they are the layout */
    private touched = false;
    /** The ball the mouse holds, and the table before it was taken */
    private held: { ball: TableBall; grip: Vector; before: Step } | null = null;
    /** The mouse is over a ball that may be taken */
    private over = false;
    /** The table of the training, as it is saved */
    private savedAs = '';
    private saveAsked = false;

    constructor(private readonly gameState: GameState, private readonly table: TrainingTable) {
    }

    private get state(): TrainingState | null {
        return this.gameState.training;
    }

    /**
     * Begins with the cue ball alone on the table, or goes on from where it was before the page was loaded again
     *
     * @param table the game, its rules and the table: another training is not gone on with
     */
    start(table = ''): void {
        this.held = null;
        this.over = false;
        this.savedAs = table;
        this.gameState.training = { off: [], canRestore: false, canUndo: false, canRedo: false, canReplay: false, replay: null, asked: null, said: null, claudeListens: false };
        if (!this.goOn()) {
            this.clear();
            this.beginHere();
        }
    }

    /** The user leaves it: nothing to go on with */
    forget(): void {
        forgetTraining();
    }

    private numbers(): (number | null)[] {
        return this.table.game().getBallSet().map(ball => ball.getBallNumber());
    }

    /** The training saved on this table; false: there is none */
    private goOn(): boolean {
        const saved = loadTraining(this.savedAs);
        if (!saved) {
            return false;
        }
        const numbers = this.numbers();
        if (JSON.stringify(numbers) !== JSON.stringify(saved.numbers)) {
            const order = snapshotOrder(numbers, saved.numbers.map((number, index) => ({ ...saved.now.places[index], number })));
            if (!order) {
                return false;
            }
            this.table.game().getBallSet().reorder(order);
        }
        this.putBack(saved.now, saved.steps, saved.undone);
        return true;
    }

    /** Saves it when all of the change under way is done; not while a ball is carried or the balls roll: then as it was before */
    private save(): void {
        if (this.saveAsked) {
            return;
        }
        this.saveAsked = true;
        queueMicrotask(() => {
            this.saveAsked = false;
            if (this.state && !this.held && !this.isRolling() && !this.state.replay) {
                saveTraining({ table: this.savedAs, numbers: this.numbers(), now: this.now(), steps: this.steps, undone: this.undone });
            }
        });
    }

    /** The table as it is now is the layout, nothing is left of what was before */
    private beginHere(): void {
        this.layout = this.table.places();
        this.touched = false;
        this.state!.canRestore = false;
        this.setSteps([]);
    }

    /** The hand shown at the pointer instead of the cue: it may take the ball there, it carries one, or it points at a shot */
    hand(): 'over' | 'holds' | 'points' | null {
        return this.isPointing() ? 'points' : this.held ? 'holds' : this.over ? 'over' : null;
    }

    /** Begins to point at a shot for Claude (SNKR-233), or gives it up */
    ask(on: boolean): void {
        this.release();
        this.over = false;
        if (on) {
            this.state!.said = null;
        }
        this.state!.asked = on ? { ball: null, pocket: null, through: [], note: '', stage: 'pointing' } : null;
        this.table.repaint();
    }

    /** The table is Claude's till it has played the shot asked for, or the user gives it up */
    isClaudes(): boolean {
        const asked = this.state?.asked;
        return !!asked && asked.stage !== 'pointing';
    }

    /** Claude has the shot asked for, or is just about to take it */
    isClaudeThinking(): boolean {
        const { asked, claudeListens } = this.state ?? {};
        return asked?.stage === 'taken' || (asked?.stage === 'sent' && !!claudeListens);
    }

    /** Words for the user, in the place of those before; empty: none */
    tell(text: string, refused = false): void {
        if (this.state) {
            this.state.said = text ? { text, refused } : null;
        }
    }

    /**
     * Claude thinks about the shot sent; false: there is none
     *
     * @param byGame the game itself looks for it
     */
    takeAsked(byGame = false): boolean {
        const asked = this.state?.asked;
        if (asked?.stage !== 'sent') {
            return false;
        }
        asked.byGame = byGame;
        asked.stage = 'taken';
        this.table.repaint();
        return true;
    }

    /** Claude is to play the shot pointed at; nothing pointed at: the one it picks */
    sendAsked(): void {
        const asked = this.state?.asked;
        if (asked) {
            asked.stage = 'sent';
            this.table.repaint();
        }
    }

    /** What is pointed at for Claude, for the words and the pictures of it */
    askedLook(): { ball: BallLook | null; pocket: Pick<PocketOfTable, 'along' | 'across'> | null; through: BallLook[] } | null {
        const asked = this.state?.asked;
        if (!asked) {
            return null;
        }
        const looks = this.table.game().getBallSet().map(ball => ball);
        return {
            ball: asked.ball === null ? null : this.lookOf(looks[asked.ball]),
            pocket: serializeTable(this.table.game()).pockets.find(({ id }) => id === asked.pocket) ?? null,
            through: asked.through.map(id => this.lookOf(looks[id])),
        };
    }

    private isPointing(): boolean {
        return this.state?.asked?.stage === 'pointing';
    }

    /**
     * Points at the ball or the pocket there: the first ball is to be potted, the next ones are hit on the way; the same one
     * again: not that
     */
    private point(at: Point): void {
        const asked = this.state!.asked!;
        const game = this.table.game();
        const ball = this.ballAt(at, POINTED_BALL);
        if (ball) {
            const id = game.getBallSet().map(each => each).indexOf(ball);
            if (ball === game.getCueBall()) {
                return;
            }
            if (asked.ball === id) {
                asked.ball = asked.through.shift() ?? null;
            } else if (asked.through.includes(id)) {
                asked.through = asked.through.filter(each => each !== id);
            } else if (asked.ball === null) {
                asked.ball = id;
            } else {
                asked.through.push(id);
            }
        } else {
            const pocket = game.getTablePots().getPots().findIndex(pot => pot.getCenter().getDistance(at) <= POINTED_POCKET * pot.getRadius());
            if (pocket >= 0) {
                asked.pocket = asked.pocket === pocket ? null : pocket;
            }
        }
        this.table.repaint();
    }

    /** The mouse takes the ball there, or points at what is there for Claude */
    grab(at: Point): void {
        if (this.isPointing()) {
            this.point(at);
            return;
        }
        const ball = this.ballAt(at);
        this.held = ball ? { ball, grip: at.createVectorTo(ball.getPosition()), before: this.now() } : null;
    }

    /** The mouse takes the ball from beside the table */
    take(id: number): void {
        const ball = this.isRolling() ? undefined : this.ballOf(id);
        this.held = ball ? { ball, grip: Vector.create(), before: this.now() } : null;
    }

    /** The mouse is there now, with the ball it holds; one carried beyond the cushions is off the table */
    drag(at: Point): void {
        if (!this.held) {
            this.over = !this.isPointing() && this.ballAt(at) !== undefined;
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

    /** The mouse lets the ball go: the whole way it was carried is one step */
    release(): void {
        const before = this.held?.before;
        this.held = null;
        if (before && JSON.stringify(before.places) !== JSON.stringify(this.table.places())) {
            this.setSteps([...this.steps, before]);
        }
    }

    /** Puts the ball on the table as near the place as it goes, by default the middle; false: there is no place for it */
    put(id: number, at?: Point): boolean {
        const ball = this.isRolling() ? undefined : this.ballOf(id);
        if (!ball) {
            return false;
        }
        const before = this.now();
        const done = this.findPlace(ball, at);
        if (done) {
            this.setSteps([...this.steps, before]);
        }
        return done;
    }

    private findPlace(ball: TableBall, at?: Point): boolean {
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

    /** The balls there, in the order of the ball set; the places are checked by the caller */
    set(places: readonly BallPlace[]): void {
        this.keep();
        this.table.place(places);
        this.changed();
    }

    /** All the balls as for the break: a new beginning, nothing to be taken back */
    rack(): void {
        this.keep();
        this.table.game().resetGame();
        this.changed();
        this.beginHere();
    }

    /** The layout exactly as it was before the shots, nothing to be taken back; the balls that roll stop */
    restore(): void {
        if (!this.state?.canRestore) {
            return;
        }
        this.release();
        this.putBack({ places: this.layout, layout: this.layout, touched: false, canRestore: false }, []);
    }

    /** Takes back what was done last: a shot (the balls that roll stop) or a change made by hand */
    undo(): void {
        if (!this.state) {
            return;
        }
        this.release();
        const before = this.steps.at(-1);
        if (before) {
            // the middle of a shot is nothing to go back to
            this.putBack(before, this.steps.slice(0, -1), this.isRolling() ? [] : [...this.undone, { ...this.now(), shot: before.shot }]);
        }
    }

    /** What was taken back last is done again; only while nothing else was done */
    redo(): void {
        if (!this.state) {
            return;
        }
        this.release();
        const after = this.undone.at(-1);
        if (after) {
            this.putBack(after, [...this.steps, { ...this.now(), shot: after.shot }], this.undone.slice(0, -1));
        }
    }

    /** The shots since the beginning (restore, rack), the oldest first, without those taken back */
    shots(): StruckShot[] {
        return this.steps.flatMap(({ shot }) => shot ?? []);
    }

    private now(): Step {
        return { places: this.table.places(), layout: this.layout, touched: this.touched, canRestore: this.state!.canRestore };
    }

    /** @param undone nothing is left of it after a new shot or change */
    private setSteps(steps: readonly Step[], undone: readonly Step[] = []): void {
        this.steps = steps;
        this.undone = undone;
        this.state!.canUndo = steps.length > 0;
        this.state!.canRedo = undone.length > 0;
        this.state!.canReplay = steps.some(({ shot }) => shot);
        // both were about the balls as they lay before
        this.state!.asked = null;
        this.table.wipe();
        this.save();
    }

    private isRolling(): boolean {
        return this.gameState.currentGameState.playing;
    }

    private putBack({ places, layout, touched, canRestore }: Step, steps: readonly Step[], undone: readonly Step[] = []): void {
        this.table.rest();
        this.table.place(places);
        this.layout = layout;
        this.touched = touched;
        this.over = false;
        this.state!.canRestore = canRestore;
        this.setSteps(steps, undone);
        this.showOff();
        this.table.repaint();
    }

    shotFired(shot: StruckShot): void {
        if (!this.state) {
            return;
        }
        this.release();
        const before = this.now();
        this.setSteps([...this.steps, { ...before, shot }]);
        if (this.touched) {
            this.layout = before.places;
            this.touched = false;
        }
        this.state.canRestore = true;
    }

    /** The balls stay where they stopped, the potted ones are off the table; the cue ball is where it was struck */
    shotCompleted(): void {
        const game = this.table.game();
        const cueBall = game.getCueBall();
        if (cueBall.isPotted()) {
            const { x, y } = this.steps[this.steps.length - 1].places[game.getBallSet().map(ball => ball).indexOf(cueBall)];
            cueBall.setPotted(false).setPosition(placeNear(game, cueBall, Point.create(x, y)) ?? cueBall.getInitialPosition());
        }
        this.showOff();
        this.save();
    }

    /** Before the whole table is changed: a layout not played yet is not lost, restore brings it back */
    private keep(): void {
        this.release();
        if (this.isRolling()) {
            // the table in the middle of a shot is nothing to go back to: the shot is taken back first
            this.putBack(this.steps[this.steps.length - 1], this.steps.slice(0, -1));
        }
        this.table.rest();
        this.setSteps([...this.steps, this.now()]);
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
        this.save();
    }

    /** The balls beside the table by their numbers (those of the set go as they were racked) */
    private showOff(): void {
        const game = this.table.game();
        const off = game.getBallSet().map((ball, id) => ({ ball, id })).filter(({ ball }) => ball.isPotted())
            .sort((one, other) => (one.ball.getBallNumber() ?? 0) - (other.ball.getBallNumber() ?? 0));
        if (off.map(({ id }) => id).join() !== this.state!.off.map(({ id }) => id).join()) {
            this.state!.off = off.map(({ ball, id }) => ({ id, look: this.lookOf(ball) }));
        }
    }

    private lookOf(ball: TableBall): BallLook {
        const type = ball.getBallType();
        return this.table.game().getBallLook()?.(ball) ?? { base: SNOOKER_BALL_COLORS[type === 'pool' ? 'white' : type], stripe: null, number: null };
    }

    private ballOf(id: number): TableBall | undefined {
        return this.table.game().getBallSet().map(ball => ball)[id];
    }

    /** @param reach how far from its centre (its radii) */
    private ballAt(at: Point, reach = 1): TableBall | undefined {
        return this.table.game().getBallSet().unpotted().filter(ball => ball.getPosition().getDistance(at) <= reach * ball.getBallRadius()).map(ball => ball)
            .sort((one, other) => one.getPosition().getDistance(at) - other.getPosition().getDistance(at)).at(0);
    }

    private isOffTable(at: Point, ball: TableBall): boolean {
        const { x0, x1, y0, y1 } = this.table.game().getTable().getPlayingSurface();
        const margin = OFF_TABLE * ball.getBallRadius();
        return at.getX() < x0 - margin || at.getX() > x1 + margin || at.getY() < y0 - margin || at.getY() > y1 + margin;
    }
}
