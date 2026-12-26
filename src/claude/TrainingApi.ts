import { watch } from 'vue';
import type { ApiShot, ApiSpin, XY } from '../api/types';
import type { BridgeHandler } from '../bridge/connection';
import { ballName, pocketName, readCommentary } from '../commentary/commentaryDrawing';
import { CommentatorPen } from '../commentary/CommentatorPen';
import type { PenMark } from '../drawing';
import { Point } from '../math/Point';
import type { TrainingShot } from '../match/GameController';
import { trainingDisplay } from '../match/displaySettings';
import type { BallPlace } from '../match/gameRecord';
import type { Training } from '../match/Training';
import type { TableBall } from '../physics/TableBall';
import type { Shot } from '../rules';
import { bestShots, copyTable } from '../shots/shotSearch';
import type { ShotGoal } from '../shots/shotSearch';
import { playShot } from '../shots/simulateShot';
import type { SimulatedShot } from '../shots/simulateShot';
import { shotCourse, shotEvents } from '../shots/shotCourse';
import type { CourseEvent } from '../shots/shotCourse';
import { lineScene, serializeTable } from '../shots/thoughtWays';
import type { Game } from '../table/Game';
import { fail, isXY, serializeBalls, xy } from './apiData';
import type { ApiFailure } from './apiData';
import { checkShot } from './checkCommands';
import { CueThoughts } from './CueThoughts';
import { searchHere } from './searchShots';
import type { SearchShots } from './searchShots';
import { shownThoughts } from './shownThoughts';
import type { ThoughtsTable } from './shownThoughts';

/** The most shots of one simulate call, and how long it may take (ms): the shots after that are left out */
const MAX_SIMULATIONS = 200;
const SIMULATION_TIME = 3000;

/** The shots remembered, and how many are told when it is not said */
const MAX_HISTORY = 100;
const HISTORY_TOLD = 5;
/** How far from the cue ball the point is that tells the direction of a shot played (units of the table) */
const AIM_DISTANCE = 30;

/** Claude waits for a shot to be asked for as long as it keeps asking (ms) */
const LISTENS = 5000;
/** The most tags of one drawing */
const MAX_TAGS = 30;

/** So many of the shots found are told */
const MAX_FOUND = 8;
/** The longest words for the user */
const MAX_SAID = 400;

/** How long the table of another game may take to open, and how often it is looked at (ms) */
const OPEN_TIME = 4000;
const LOOK_STEP = 50;

const REPLAYED = 'the user watches the shots played again';

/** Balls touching each other may overlap by the rounding of the numbers (units of the table) */
const EPSILON = 1e-6;

/** The table of a training: the game with its variant of the rules, the size of the table, the number of the reds */
export interface TrainingTableOf {
    game: string;
    rules?: string;
    table?: string;
    reds?: number;
}

/** A ball by its number (pool) or its name (white, red, yellow…); any red is meant by red */
export interface PlacedBall extends XY {
    ball: string | number;
}

export interface TrainingApiHost extends ThoughtsTable {
    readonly training: Training;
    onTrainingShot(listener: (shot: TrainingShot) => void): void;
    showPen(marks: readonly PenMark[]): void;
}

/** The shot the user has asked for (AskedShot) */
export interface AskedOfClaude {
    /** The one pointed at; null: Claude picks the shot */
    ball: string | null;
    pocket: { id: number; x: number; y: number; along: string; across: string } | null;
    /** The balls to be hit on the way */
    through: string[];
    /** What the user has written to it: how to play it, what else is to happen; null: nothing */
    note: string | null;
}

export interface RolledShot {
    /** What happened, in words (shotCourse) */
    course: string[];
    /** All of it in its order: who hit whom, the cushions, the pockets */
    events: CourseEvent[];
    potted: string[];
    /** The balls on the table after it */
    balls: PlacedBall[];
}

/** What a shot is searched for: as ShotGoal, the balls and the pocket (lt mt rt lb mb rb) by their names */
export interface SearchAsked extends Pick<ShotGoal, 'kick' | 'bank' | 'alone' | 'minPower' | 'maxPower' | 'spin'> {
    ball?: string | number;
    pocket?: string;
    through?: (string | number)[];
    first?: string | number;
    kiss?: string | number;
    also?: (string | number)[];
    apart?: { ball: string | number; from: string | number; distance: number }[];
    near?: (PlacedBall & { within: number })[];
}

/** A shot found, with all that it does */
export interface FoundForClaude extends RolledShot {
    aimAt: XY;
    power: number;
    spin: ApiSpin;
    /** 0 – 1: how much of a small error of the hand it forgives */
    ease: number;
}

/** A shot played in the training, by the user or by Claude: simulate gives the same from aimAt, power and spin */
export interface PlayedShot extends RolledShot {
    /** From 1; simulate({ from }) tries other shots from the same balls */
    number: number;
    by: 'user' | 'claude';
    /** What the user had asked for */
    asked?: AskedOfClaude;
    game: string | null;
    before: PlacedBall[];
    aimAt: XY;
    power: number;
    spin: ApiSpin;
}

type Answer<T = object> = ({ ok: true } & T) | ApiFailure;

/**
 * The training for Claude outside of the page (SNKR-233): it sees the table, sets the balls, tries the shots on copies of
 * them and plays them on the table. Without errors of a hand: the shots are to be shown.
 */
export class TrainingApi {
    /** The last shots, taken back later or not, with what they need to be tried again */
    private readonly history: { played: PlayedShot; game: Game; places: BallPlace[] }[] = [];
    private count = 0;
    /** What the shot that shoot plays now was asked for with */
    private playedFor: AskedOfClaude | null = null;
    private listens: ReturnType<typeof setTimeout> | undefined;
    /** The cue at the shots tried for the one the user has asked for, as in a match */
    private readonly thoughts: CueThoughts;
    /** The spin the user had set before Claude began to think */
    private spin: ApiSpin = { forward: 0, side: 0 };

    /**
     * @param strike shows the cue at the shot, then plays it (PlayerApi.tryShot); the mouse does nothing meanwhile
     * @param open the training on another table; false: there is no such game
     * @param searchShots tries many shots, in workers
     */
    constructor(
        private readonly host: TrainingApiHost,
        private readonly strike: (shot: { balls: { id: number; x: number; y: number }[]; aimAt: XY; power: () => number; spin: ApiSpin }) => Promise<boolean>,
        private readonly open: (table: TrainingTableOf) => Promise<boolean>,
        private readonly searchShots: SearchShots = searchHere,
    ) {
        host.onTrainingShot(shot => this.remember(shot));
        this.thoughts = new CueThoughts({
            ...shownThoughts(host, () => trainingDisplay.thinking),
            cueBall: () => this.mayThink() ? xy(host.findGame()!.getCueBall().getPosition()) : null,
            // the balls are not in hand here
            carry: () => undefined,
        });
        watch(() => host.training.isClaudeThinking(), thinking => {
            const { spinPower } = host.getGameState();
            if (thinking) {
                this.spin = { forward: spinPower.getForwardSpinPower(), side: spinPower.getSideSpinPower() };
                return;
            }
            this.thoughts.stop();
            // given up by the user: the table is theirs again
            if (!('ok' in this.still())) {
                host.showAim(null);
                spinPower.setPower(this.spin.forward, this.spin.side);
            }
        });
    }

    private mayThink(): boolean {
        return this.host.training.isClaudeThinking() && !('ok' in this.still());
    }

    handlers(): Record<string, BridgeHandler> {
        const data = (args: unknown) => (args ?? {}) as never;
        return {
            getState: () => this.getState(),
            set: args => this.set(data(args)),
            simulate: args => this.simulate((args as { shots?: never } | undefined)?.shots ?? data(args), (args as { from?: number } | undefined)?.from),
            search: args => this.search(data(args)),
            shots: args => this.shots(data(args)),
            shoot: args => this.shoot(data(args)),
            restore: () => this.restore(),
            asked: () => this.takeAsked(),
            draw: args => this.draw(data(args)),
            say: args => this.say(data(args)),
        };
    }

    getState(): Answer<{ state: object }> {
        const game = this.game();
        if (!game) {
            return this.noTraining();
        }
        const { game: name, rules, table, reds, currentGameState } = this.host.getGameState();
        const { x0, x1, y0, y1 } = game.getTable().getPlayingSurface();
        return {
            ok: true,
            state: {
                game: name, rules, table, reds,
                rolling: currentGameState.playing,
                ballRadius: game.getCueBall().getBallRadius(),
                // the cushions: the centre of a ball is at least its radius away
                surface: { x0, x1, y0, y1 },
                pockets: serializeTable(game).pockets.map(({ id, x, y, along, across }) => ({ id, x, y, along, across })),
                balls: placed(game),
                off: serializeBalls(game, null).filter(ball => ball.potted).map(ballName),
                // what the user points at
                asked: this.asked(game),
            },
        };
    }

    /**
     * Exactly these balls on the table, the others beside it: one change of the layout, which can be taken back.
     */
    async set({ balls, ...table }: Partial<TrainingTableOf> & { balls: PlacedBall[] }): Promise<Answer<{ state: object }>> {
        if (!this.game()) {
            return this.noTraining();
        }
        if (this.host.getGameState().choice) {
            return fail('a question to the user is open');
        }
        if (this.host.getGameState().trial === 'again') {
            return fail(REPLAYED);
        }
        if (!this.isOn(table) && !await this.openTable(table)) {
            return fail(`there is no training of the game ${table.game} on such a table`);
        }
        const game = this.game();
        if (!game) {
            return this.noTraining();
        }
        const places = placesOf(game, balls);
        if (typeof places === 'string') {
            return fail(places);
        }
        this.host.training.set(places);
        return this.getState();
    }

    /** The last shots played on the table, the oldest first */
    shots({ last = HISTORY_TOLD }: { last?: number } = {}): Answer<{ shots: PlayedShot[] }> {
        return { ok: true, shots: last > 0 ? this.history.slice(-last).map(({ played }) => played) : [] };
    }

    /**
     * What the shots would give, on copies of the balls. While the user waits for a shot the cue shows some of them.
     *
     * @param from the balls as before the shot with this number (shots); left out: as they lie now
     */
    simulate(shots: SimulatedShot[], from?: number): Answer<{ results: RolledShot[]; truncated: boolean }> {
        const game = this.still();
        if ('ok' in game) {
            return game;
        }
        if (from === undefined) {
            const answer = this.tryShots(game, shots);
            if (answer.ok && this.mayThink()) {
                this.thoughts.add(shots.filter(({ cueBallAt }) => !cueBallAt).map(({ aimAt, power, spin }) => ({ aimAt: { ...aimAt }, power, spin })));
            }
            return answer;
        }
        const then = this.history.find(({ played }) => played.number === from);
        if (!then || then.game !== game) {
            return fail(then ? `the shot ${from} was played on another table` : `there is no shot ${from}`);
        }
        // the table is not painted meanwhile
        const now = game.getBallSet().map(ball => ({ ...xy(ball.getPosition()), potted: ball.isPotted() }));
        putBalls(game, then.places);
        try {
            return this.tryShots(game, shots);
        } finally {
            putBalls(game, now);
        }
    }

    private tryShots(game: Game, shots: SimulatedShot[]): Answer<{ results: RolledShot[]; truncated: boolean }> {
        if (!Array.isArray(shots) || !shots.length || shots.length > MAX_SIMULATIONS) {
            return fail(`give 1 – ${MAX_SIMULATIONS} shots`);
        }
        const wrong = shots.map(shot => checkShot(game, shot, shot?.cueBallAt)).findIndex(Boolean);
        if (wrong >= 0) {
            return fail(`shot ${wrong}: ${checkShot(game, shots[wrong], shots[wrong]?.cueBallAt)!.error}`);
        }
        const start = performance.now();
        const results: RolledShot[] = [];
        for (const shot of shots) {
            if (results.length && performance.now() - start > SIMULATION_TIME) {
                break;
            }
            results.push(roll(game, shot));
        }
        return { ok: true, results, truncated: results.length < shots.length };
    }

    /**
     * The best shots that pot a ball and do all that is asked for, from the balls as they lie. While the user waits for a
     * shot the cue shows some of those tried.
     */
    async search(asked: SearchAsked, signal?: AbortSignal): Promise<Answer<{ shots: FoundForClaude[] }>> {
        const game = this.still();
        if ('ok' in game) {
            return game;
        }
        const goal = goalOf(game, asked);
        if (typeof goal === 'string') {
            return fail(goal);
        }
        const table = copyTable(game);
        const found = await this.searchShots(table, goal, { signal, onTries: tries => this.mayThink() && this.thoughts.add(tries) });
        if (this.still() !== game || JSON.stringify(copyTable(game)) !== JSON.stringify(table)) {
            return fail('the balls have been moved meanwhile');
        }
        const shots = bestShots(found, xy(game.getCueBall().getPosition()), MAX_FOUND);
        return { ok: true, shots: shots.map(({ aimAt, power, spin, ease }) => ({ aimAt, power, spin, ease, ...roll(game, { aimAt, power, spin }) })) };
    }

    /** Words for the user over the table: what was played and why, or (refused) why it cannot be */
    say({ text, refused = false }: { text?: string; refused?: boolean }): Answer {
        if (typeof text !== 'string' || !text.trim()) {
            return fail('text: the words for the user');
        }
        if (!this.game()) {
            return this.noTraining();
        }
        if (refused) {
            // the table is the user's again
            this.host.training.ask(false);
        }
        this.host.training.tell(text.trim().slice(0, MAX_SAID), refused);
        return { ok: true };
    }

    /** Plays the shot on the table; answers when the balls have stopped */
    async shoot(shot: ApiShot): Promise<Answer<RolledShot>> {
        const game = this.still();
        if ('ok' in game) {
            return game;
        }
        const wrong = checkShot(game, shot);
        if (wrong) {
            return wrong;
        }
        const result = roll(game, shot);
        // the choice is made
        this.thoughts.stop();
        // the strike ends the asking
        this.playedFor = this.askedNow();
        const balls = serializeBalls(game, null).filter(ball => !ball.potted).map(({ id, x, y }) => ({ id, x, y }));
        if (!await this.strike({ balls, aimAt: shot.aimAt, power: () => shot.power, spin: shot.spin ?? { forward: 0, side: 0 } })) {
            return fail('the user changed the table before the strike');
        }
        await until(() => !this.host.getGameState().currentGameState.playing);
        return { ok: true, ...result };
    }

    /** The layout as it was before the shots */
    restore(): Answer<{ state: object }> {
        if (!this.game()) {
            return this.noTraining();
        }
        if (this.host.getGameState().trial === 'again') {
            return fail(REPLAYED);
        }
        this.host.training.restore();
        return this.getState();
    }

    private asked(game: Game): AskedOfClaude | null {
        const asked = this.host.getGameState().training?.asked;
        if (!asked) {
            return null;
        }
        const names = serializeBalls(game, null).map(ballName);
        const pocket = serializeTable(game).pockets.find(({ id }) => id === asked.pocket);
        return {
            ball: asked.ball === null ? null : names[asked.ball],
            pocket: pocket ? { id: pocket.id, x: pocket.x, y: pocket.y, along: pocket.along, across: pocket.across } : null,
            through: asked.through.map(id => names[id]),
            note: asked.note.trim() || null,
        };
    }

    /** What the user asks for, taken or not */
    askedNow(): AskedOfClaude | null {
        const game = this.game();
        return game && this.asked(game);
    }

    /** The shot the user wants to be played, given once; null: none yet. Asked again and again while Claude waits for one. */
    takeAsked(): Answer<{ asked: AskedOfClaude | null }> {
        const game = this.game();
        const { training } = this.host.getGameState();
        if (!game || !training) {
            return this.noTraining();
        }
        training.claudeListens = true;
        clearTimeout(this.listens);
        this.listens = setTimeout(() => training.claudeListens = false, LISTENS);
        return { ok: true, asked: this.host.training.takeAsked() ? this.asked(game) : null };
    }

    /**
     * Draws on the table with the pen of the commentator, in the place of what was drawn before; till the next shot or change
     * of the layout. No tags: what was drawn goes out.
     *
     * @param tags as those of the commentator (commentaryDrawing.ts): 6, 6>rb, 9>rt/y0, 3+2>lt; the places (x and ~) in the
     * numbers of the table
     */
    draw({ tags = [] }: { tags?: string[] } = {}): Answer<{ problems: string[] }> {
        const game = this.still();
        if ('ok' in game) {
            return game;
        }
        if (!Array.isArray(tags) || tags.length > MAX_TAGS || tags.some(tag => typeof tag !== 'string' || /[[\]]/.test(tag))) {
            return fail(`tags: up to ${MAX_TAGS} texts, e.g. ["6>rb", "x 16,94"]`);
        }
        const scene = lineScene(game);
        const { x0, y0 } = scene.bounds;
        // the commentator counts from the corner of the cloth
        const own = tags.map(tag => tag.replace(/^\s*([x~])\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/, (_, kind: string, x: string, y: string) => `${kind} ${(Number(x) - x0).toFixed(3)},${(Number(y) - y0).toFixed(3)}`));
        const { drawings, problems } = readCommentary(own.map(tag => `[${tag}]`).join(' '), scene, serializeBalls(game, null).map(ballName));
        this.host.showPen([]);
        new CommentatorPen(marks => this.host.showPen(marks)).heard({ id: 0, drawings }, Infinity, performance.now());
        return { ok: true, problems };
    }

    private remember({ balls: places, speed, forward, side, shown, shot }: TrainingShot): void {
        const game = this.game();
        if (!game) {
            return;
        }
        const balls = serializeBalls(game, null);
        const length = Math.hypot(speed.x, speed.y);
        const cueBall = places[balls.findIndex(({ type }) => type === 'white')];
        const played: PlayedShot = {
            number: ++this.count,
            by: shown ? 'claude' : 'user',
            ...(shown && this.playedFor ? { asked: this.playedFor } : {}),
            game: this.host.getGameState().game,
            before: onTable(balls.map((ball, id) => ({ ...ball, ...places[id] }))),
            aimAt: { x: cueBall.x + speed.x / length * AIM_DISTANCE, y: cueBall.y + speed.y / length * AIM_DISTANCE },
            // a faster mouse strikes no harder (cueLaunch)
            power: Math.min(100, length / game.getPhysics().getSetting('maxShotPower') * 100),
            spin: { forward, side },
            ...told(game, shot, game.getBallSet().map(ball => ball)),
        };
        this.history.push({ played, game, places });
        this.history.splice(0, this.history.length - MAX_HISTORY);
    }

    private game(): Game | null {
        return this.host.getGameState().training && this.host.findGame();
    }

    /** The table when a shot may be played on it */
    private still(): Game | ApiFailure {
        const { currentGameState, choice, trial } = this.host.getGameState();
        const game = this.game();
        return !game ? this.noTraining()
            : currentGameState.playing || trial !== 'free' ? fail('the balls roll, or a shot is about to be played')
                : choice ? fail('a question to the user is open') : game;
    }

    private noTraining(): ApiFailure {
        return fail('no training is open: the user opens it on the welcome screen (Trenuj)');
    }

    private isOn({ game, rules, table, reds }: Partial<TrainingTableOf>): boolean {
        const now = this.host.getGameState();
        return (game ?? now.game) === now.game && (rules ?? now.rules) === now.rules && (table ?? now.table) === now.table && (reds ?? now.reds) === now.reds;
    }

    /** What is not said of the table is as now in the same game, as usual in another one */
    private async openTable(asked: Partial<TrainingTableOf>): Promise<boolean> {
        const { game, rules, table, reds } = this.host.getGameState();
        const same = asked.game === undefined || asked.game === game;
        const before = this.game();
        if (!await this.open(same ? { rules, table, reds, ...asked, game: game! } : { ...asked, game: asked.game! })) {
            return false;
        }
        return until(() => this.game() !== null && this.game() !== before && this.isOn({ game: asked.game }), OPEN_TIME);
    }
}

/** Waits; false: not within the time (ms) */
async function until(done: () => boolean, time = Infinity): Promise<boolean> {
    for (let waited = 0; !done(); waited += LOOK_STEP) {
        if (waited >= time) {
            return false;
        }
        await new Promise(resolve => setTimeout(resolve, LOOK_STEP));
    }
    return true;
}

function placed(game: Game): PlacedBall[] {
    return onTable(serializeBalls(game, null));
}

function onTable(balls: ReturnType<typeof serializeBalls>): PlacedBall[] {
    return balls.filter(ball => !ball.potted).map(ball => ({ ball: ballName(ball), x: ball.x, y: ball.y }));
}

function putBalls(game: Game, places: readonly BallPlace[]): void {
    game.getBallSet().map(ball => ball).forEach((ball, id) => ball.setPosition(Point.create(places[id].x, places[id].y)).setPotted(places[id].potted));
}

/** The place of every ball of the game, in their order; else what is wrong */
function placesOf(game: Game, asked: readonly PlacedBall[]): BallPlace[] | string {
    if (!Array.isArray(asked) || !asked.length) {
        return 'balls: [{"ball": 9, "x": 20, "y": 50}, …], the cue ball is "white"';
    }
    const balls = serializeBalls(game, null);
    const { x0, x1, y0, y1 } = game.getTable().getPlayingSurface();
    const pots = game.getTable().getTablePots().getPots();
    const places = new Map<number, XY>();
    for (const each of asked) {
        const name = String(each?.ball);
        const ball = balls.find(({ id, type, number }) => !places.has(id) && (number === null ? type === name || ballName(balls[id]) === name : String(number) === name));
        if (!ball) {
            return `there is no ball ${name} in this game, or it is given twice`;
        }
        if (!isXY(each)) {
            return `the ball ${name} needs the numbers x and y`;
        }
        const { x, y } = each;
        const { radius } = ball;
        if (x < x0 + radius - EPSILON || x > x1 - radius + EPSILON || y < y0 + radius - EPSILON || y > y1 - radius + EPSILON) {
            return `the ball ${name} is beyond the cushions: x ${x0 + radius} – ${x1 - radius}, y ${y0 + radius} – ${y1 - radius}`;
        }
        if (pots.some(pot => Math.hypot(pot.getCenter().getX() - x, pot.getCenter().getY() - y) < pot.getRadius())) {
            return `the ball ${name} is in a pocket there`;
        }
        const other = [...places].find(([id, at]) => Math.hypot(at.x - x, at.y - y) < balls[id].radius + radius - EPSILON);
        if (other) {
            return `the balls ${ballName(balls[other[0]])} and ${name} lie on each other`;
        }
        places.set(ball.id, { x, y });
    }
    if (!balls.some(({ id, type }) => type === 'white' && places.has(id))) {
        return 'the cue ball ("white") needs a place too';
    }
    return balls.map(({ id, x, y }) => ({ x, y, ...places.get(id), potted: !places.has(id) }));
}

/** What is searched for with the balls by their ids; else what is wrong */
function goalOf(game: Game, { ball, pocket, through, first, kiss, also, apart, near, ...rest }: SearchAsked): ShotGoal | string {
    const balls = serializeBalls(game, null);
    const pockets = serializeTable(game).pockets.map(pocketName);
    const wrong: string[] = [];
    const idOf = (name: string | number, cueBallToo = false): number => {
        const id = balls.findIndex(each => !each.potted && (cueBallToo || each.type !== 'white') && (ballName(each) === String(name) || each.type === 'white' && name === 'white'));
        if (id < 0) {
            wrong.push(`there is no ball ${name} on the table`);
        }
        return id;
    };
    const numbers = [rest.kick, rest.bank, rest.minPower, rest.maxPower, rest.spin?.forward, rest.spin?.side, ...(apart ?? []).map(({ distance }) => distance), ...(near ?? []).flatMap(({ x, y, within }) => [x, y, within])];
    if (numbers.some(value => value !== undefined && !Number.isFinite(value)) || (rest.spin && [rest.spin.forward, rest.spin.side].some(value => !Number.isFinite(value)))) {
        return 'the conditions need numbers';
    }
    const pocketId = pocket === undefined ? undefined : pockets.indexOf(pocket);
    if (pocketId === -1) {
        return `pocket: one of ${pockets.join(', ')}`;
    }
    const goal: ShotGoal = {
        ...rest,
        pocket: pocketId,
        ball: ball === undefined ? undefined : idOf(ball),
        first: first === undefined ? undefined : idOf(first),
        kiss: kiss === undefined ? undefined : idOf(kiss, true),
        through: through?.map(each => idOf(each)),
        also: also?.map(each => idOf(each)),
        apart: apart?.map(each => ({ ball: idOf(each.ball, true), from: idOf(each.from, true), distance: each.distance })),
        near: near?.map(each => ({ ball: idOf(each.ball, true), x: each.x, y: each.y, within: each.within })),
    };
    return wrong[0] ?? goal;
}

/** The shot on copies of the balls: the table does the same, the physics has no randomness */
function roll(game: Game, shot: SimulatedShot): RolledShot {
    const { copies, shotData } = playShot(game, shot);
    return told(game, shotData, copies);
}

/** @param rolled the balls of the shot where they stopped, in the order of the set */
function told(game: Game, shot: Shot<TableBall>, rolled: TableBall[]): RolledShot {
    const balls = serializeBalls(game, null).map((ball, id) => ({ ...ball, ...xy(rolled[id].getPosition()), potted: rolled[id].isPotted() }));
    const names = balls.map(ballName);
    const course = { events: shot.getLog().getEvents(), idOf: (ball: unknown) => rolled.indexOf(ball as TableBall), balls, names, table: serializeTable(game) };
    return {
        course: shotCourse({ ...course, call: null }),
        events: shotEvents(course),
        potted: shot.getBallsPotted().map(ball => names[rolled.indexOf(ball as TableBall)]),
        balls: onTable(balls),
    };
}
