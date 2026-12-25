import { Point } from '../math/Point';
import { TableBall } from '../physics/TableBall';
import { TableBallSet } from '../physics/TableBallSet';
import type { Game } from '../table/Game';
import { eyeError, turnShot } from './eyeError';
import { executeShot, seededRandom } from '../players/levels';
import type { ClaudeLevel } from '../players/levels';
import { playShot } from '../shots/simulateShot';
import type { ApiExecutedShot, XY } from '../api/types';

/** How many times a player plays a trial */
const SHOTS = 200;

/** The step of the directions the shot of an exact hand is looked for with (degrees) */
const STEP = 0.04;

/** How near to the middle of its pocket a potted ball lies (table units) */
const POCKET_REACH = 8;

/** A pool ball (cm): the measure of the table */
const BALL_CM = 5.715;

/**
 * The shots that show what the traits of a player give (SNKR-142), on the 9 ft pool table: the balls and the pocket as
 * [up from the bottom cushion, right from the left one] of the screen, the playing area is 48 × 97.
 */
const TRIALS = {
    /** A straight pot from nearby, softly and very hard */
    easy: { cue: [24, 40], ball: [12, 20], pocket: [0, 0], power: 20, forward: 0 },
    hard: { cue: [24, 40], ball: [12, 20], pocket: [0, 0], power: 80, forward: 0 },
    /** A cut of about 35° half a table from the pocket */
    long: { cue: [20, 74], ball: [24, 48], pocket: [0, 0], power: 27, forward: 0 },
    /** An easy pot, the cue ball runs off the cushions back to the other end of the table (over 3 m) */
    position: { cue: [18, 46], ball: [12, 20], pocket: [0, 0], power: 38, forward: 0.5 },
    /** Off the bottom cushion to the top right pocket, at about 35°: straight into the cushion the eye has nothing to misjudge */
    bank: { cue: [38, 37], ball: [20, 50], pocket: [48.4, 97], power: 32, forward: 0 },
} as const satisfies Record<string, { cue: readonly [number, number]; ball: readonly [number, number]; pocket: readonly [number, number]; power: number; forward: number }>;

export type TrialName = keyof typeof TRIALS;

export const TRIAL_NAMES = Object.keys(TRIALS) as TrialName[];

export interface TrialResult {
    /** Potted of 100 */
    potted: number;
    /** How far from its place the cue ball stops (cm, the middle value; Infinity: it is mostly potted) */
    off: number;
}

/**
 * Plays the trials with the errors of a player, by the physics of the game.
 */
export class TraitTrials {
    /** The shots of an exact hand, and where the cue ball stops after them */
    private readonly exact = new Map<TrialName, { shot: ApiExecutedShot; stop: XY }>();
    private readonly results = new Map<string, TrialResult>();

    /** @param game a 9 ft pool game only for the trials: its balls are replaced */
    constructor(private readonly game: Game) {
    }

    /** Finds the shot of an exact hand: the middle of the widest window of the directions that pot the ball */
    prepare(name: TrialName): { shot: ApiExecutedShot; stop: XY } {
        const known = this.exact.get(name);
        if (known) {
            return known;
        }
        const { power, forward } = TRIALS[name];
        const { cue, ball, radius } = this.setTable(name);
        const straight: ApiExecutedShot = { aimAt: ball, power, spin: { forward, side: 0 } };
        const most = Math.asin(2 * radius / Math.hypot(ball.x - cue.x, ball.y - cue.y)) * 180 / Math.PI;
        let best = { from: 0, count: 0 };
        let run = best;
        for (let angle = -most; angle < most; angle += STEP) {
            if (this.roll(name, turnShot(cue, straight, angle)).potted) {
                run = { from: run.count ? run.from : angle, count: run.count + 1 };
                best = run.count > best.count ? run : best;
            } else {
                run = { from: 0, count: 0 };
            }
        }
        const shot = turnShot(cue, straight, best.from + (best.count - 1) * STEP / 2);
        const { potted, stop } = this.roll(name, shot);
        if (!potted || !stop) {
            throw new Error(`No pot in the trial "${name}"`);
        }
        const exact = { shot, stop };
        this.exact.set(name, exact);
        return exact;
    }

    measure(name: TrialName, player: ClaudeLevel): TrialResult {
        const { aimSigma, aimPerPower, powerSigma, spinSigma, blunderRate } = player;
        const eyeSigma = name === 'bank' ? player.eyeSigma : 0;
        const key = [name, aimSigma, aimPerPower, powerSigma, spinSigma, blunderRate, eyeSigma].join();
        const known = this.results.get(key);
        if (known) {
            return known;
        }
        const { shot, stop } = this.prepare(name);
        const { cue, radius } = this.setTable(name);
        const offs: number[] = [];
        let potted = 0;
        for (let i = 0; i < SHOTS; i++) {
            // the same dice for every player: the difference is the player, not the luck
            const aimed = eyeSigma ? turnShot(cue, shot, eyeError(this.game, shot, eyeSigma, seededRandom(5000 + i))) : shot;
            const played = this.roll(name, executeShot(player, cue, aimed, seededRandom(1000 + i)));
            potted += played.potted ? 1 : 0;
            offs.push(played.stop ? Math.hypot(played.stop.x - stop.x, played.stop.y - stop.y) * BALL_CM / (2 * radius) : Infinity);
        }
        const result = { potted: Math.round(100 * potted / SHOTS), off: offs.sort((a, b) => a - b)[SHOTS / 2] };
        this.results.set(key, result);
        return result;
    }

    private place([up, right]: readonly [number, number]): XY {
        const { x0, y0 } = this.game.getTable().getPoolLayout()!;
        return { x: x0 + up, y: y0 + right };
    }

    /** The two balls of the trial on the table */
    private setTable(name: TrialName): { cue: XY; ball: XY; radius: number } {
        const radius = this.game.getCueBall().getBallRadius();
        const cue = this.place(TRIALS[name].cue);
        const ball = this.place(TRIALS[name].ball);
        this.game.setBallSet(new TableBallSet([
            new TableBall(radius, 'white', Point.create(cue.x, cue.y)),
            new TableBall(radius, 'pool', Point.create(ball.x, ball.y), 1),
        ]));
        return { cue, ball, radius };
    }

    /** The ball potted to its pocket and not the cue ball; where the cue ball stops (null: potted) */
    private roll(name: TrialName, shot: ApiExecutedShot): { potted: boolean; stop: XY | null } {
        const pocket = this.place(TRIALS[name].pocket);
        const [cue, ball] = playShot(this.game, shot).copies;
        const at = ball.getPosition();
        const stop = cue.isPotted() ? null : { x: cue.getPosition().getX(), y: cue.getPosition().getY() };
        return { potted: stop !== null && ball.isPotted() && Math.hypot(at.getX() - pocket.x, at.getY() - pocket.y) < POCKET_REACH, stop };
    }
}
