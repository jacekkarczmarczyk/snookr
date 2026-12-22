import type { BallColor, Ball } from '../ball';
import { BallSet } from '../BallSet';
import { distance } from '../geometry';
import type { BoardNote, Foul, MissCount } from '../messages';
import type { CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotClock, ShotJudgment, ShotOutcome, Ruleset } from '../Ruleset';
import { ShotRecorder } from '../Shot';
import type { Shot } from '../Shot';
import { isBallOn, judgedShot, withoutFreeBall } from './ballOn';
import type { SnookerBallOn, SnookerShot, Turn } from './ballOn';
import { getFoulOptions, MAX_MISSES } from './foulOptions';
import { getFouls } from './fouls';
import { getPointsRemaining, getSnookersRequired, isFrameBall } from './frameInfo';
import { nextTurn } from './nextTurn';
import { ballOnFoulValue, getBallsToRespot, getPoints } from './points';
import { isSnookered, leavesSnookerBehindNominatedBall } from './snookered';
import { getTouchingBalls } from '../touchingBall';

export interface SnookerState extends FrameState, Turn {
    /** The ball on */
    readonly ballOn: SnookerBallOn;
    /** Misses in a row after which the balls were put back */
    readonly missCount: number;
    /** Shoot Out: the cue ball in hand anywhere after a foul (R15) */
    readonly inHandAnywhere?: boolean;
    /** Shoot Out: the sudden death blue ball decider (R14) */
    readonly decider?: BlueDecider;
}

/** Attempts and pots of each player in the blue ball decider (Snooker Shootout R14) */
export interface BlueDecider {
    readonly attempts: readonly [number, number];
    readonly pots: readonly [number, number];
}

export interface SnookerOptions {
    /** WPBSA Snooker Shootout Competition Rules: the frame and the shot clock, the fouls of the Shoot Out */
    shootOut: boolean;
    /** Six Reds Snooker (WPBSA S3 R19): five misses, then the cue ball from anywhere; no snooker behind the colour */
    sixReds: boolean;
}

export const SNOOKER: SnookerOptions = { shootOut: false, sixReds: false };
export const SNOOKER_SHOOTOUT: SnookerOptions = { shootOut: true, sixReds: false };
export const SNOOKER_SIX_REDS: SnookerOptions = { shootOut: false, sixReds: true };

/** Six Reds Snooker R19(a): no more than five misses in a row */
const SIX_REDS_MAX_MISSES = 5;

/** Snooker Shootout R1: ten minutes; R3: 15 seconds a shot, 10 in the last five minutes */
const SHOOTOUT_FRAME_SECONDS = 600;
const SHOOTOUT_LAST_MINUTES = 300;

/** Snooker Shootout R16, R17: the penalty is at least five points */
const SHOOTOUT_MIN_PENALTY = 5;

function snookerState({ player, ballOn }: Turn, missCount = 0): SnookerState {
    return { player, ballOn, missCount };
}

/** The colour of the ball on in sequence (the re-spotted black, the blue of the decider) */
function colorOn(player: number, color: BallColor): SnookerState {
    return snookerState({ player, ballOn: { kind: 'color', color } });
}

/** A cushion hit this close to where the ball dropped (in ball radii) is a hit of the jaws of the pocket */
const JAW_REACH = 4;

/**
 * Snooker Shootout R14: the ball potted directly - hit first, alone in the pocket, without a cushion away from the
 * jaws of its pocket.
 */
function isDirectPot(shotData: Shot, color: BallColor): boolean {
    const first = shotData.getFirstTouched();
    const potted = shotData.getBallsPotted();
    const ball = potted[0];
    if (!first || first.getBallType() !== color || potted.length !== 1 || !ball || ball.getBallType() !== color) {
        return false;
    }
    return shotData.getLog().getEvents().every(event => event.type !== 'cushion' || event.ball !== ball
        || distance(event.position, ball.getPosition()) <= ball.getBallRadius() * JAW_REACH);
}

/**
 * A player cannot draw level with the points left on the table (needs snookers).
 */
function needsSnookers([score0, score1]: [number, number], pointsRemaining: number): boolean {
    return getSnookersRequired(score0, score1, pointsRemaining) > 0 || getSnookersRequired(score1, score0, pointsRemaining) > 0;
}

/**
 * Rules of snooker (the judgment of a shot on the ball on is in ballOn.ts, points.ts and nextTurn.ts): the choice
 * after a foul with the miss rule, the re-spotted black after a tie, the indicators of the position.
 */
export class SnookerRuleset<B extends Ball = Ball> implements Ruleset<SnookerState, B> {
    readonly frameSeconds?: number;

    constructor(private readonly options: SnookerOptions = SNOOKER) {
        this.frameSeconds = options.shootOut ? SHOOTOUT_FRAME_SECONDS : undefined;
    }

    /**
     * Snooker Shootout R3: 15 seconds a shot in the first five minutes, 10 in the last five (and in the decider);
     * no extension. Snooker has no shot clock.
     */
    shotClock(_state: SnookerState, frameSeconds: number): ShotClock | null {
        if (!this.options.shootOut) {
            return null;
        }
        return { seconds: frameSeconds < SHOOTOUT_LAST_MINUTES ? 15 : 10, extension: 0 };
    }

    /**
     * Snooker Shootout R16: a time foul - five points or the value of the ball on, whichever is greater, the
     * incoming player plays from in hand anywhere; in the decider the attempt is lost; R13: with the black alone the
     * foul ends the frame.
     */
    timeFoul(state: SnookerState, context: RulesContext<B>): ShotOutcome<SnookerState, B> {
        const noShot = new ShotRecorder<B>();
        if (state.decider) {
            return this.deciderAttempt(state, noShot);
        }
        const penalty = Math.max(SHOOTOUT_MIN_PENALTY, -ballOnFoulValue(state.ballOn, noShot));
        const points: [number, number] = [0, 0];
        points[1 - state.player] = penalty;
        const outcome = { points, ballsToRespot: [], winner: null, message: null };
        const next = nextTurn(state, noShot, new BallSet(context.balls).unpotted());
        if (!next) {
            return this.frameOver(outcome, context);
        }
        return { ...outcome, ...this.shootOutFoul(state.player, penalty, next, [{ kind: 'time' }]) };
    }

    /**
     * Snooker Shootout R1, R14: the time is up - the higher score wins the frame; equal scores go to the blue ball
     * decider.
     */
    timeUp(state: SnookerState, context: RulesContext<B>): ShotOutcome<SnookerState, B> {
        if (state.decider) {
            // the decider after the last black goes on without the frame clock
            return { points: [0, 0], ballsToRespot: [], winner: null, choices: [{ state, cueBallInHand: true }], message: null };
        }
        const [score0, score1] = context.scores;
        if (score0 === score1) {
            return { points: [0, 0], winner: null, ...this.blueDecider(score0, 'timeUp', context) };
        }
        const winner = score0 > score1 ? 0 : 1;
        return {
            points: [0, 0],
            ballsToRespot: [],
            winner,
            choices: [],
            message: { kind: 'timeUp', scores: [score0, score1], winner },
        };
    }

    /**
     * The frame starts with a red; a game without reds (e.g. the black ball game) starts with the lowest colour on
     * the table.
     */
    startFrame(breaker: number, balls: readonly B[]): SnookerState {
        const has = (type: BallColor): boolean => balls.some(ball => ball.getBallType() === type);
        if (has('red')) {
            return snookerState({ player: breaker, ballOn: { kind: 'red' } });
        }

        const colors: BallColor[] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];
        return colorOn(breaker, colors.find(has) ?? 'black');
    }

    evaluate(state: SnookerState, shot: Shot<B>, context: RulesContext<B>): ShotOutcome<SnookerState, B> {
        if (state.decider) {
            return this.deciderAttempt(state, shot);
        }
        const { ballOn, player } = state;
        const ballsUnpotted = new BallSet(context.balls).unpotted();
        const shotData = this.judged(state, shot, ballsUnpotted);
        let shotPoints = getPoints(ballOn, shotData);
        // Snooker Shootout R17: some ball must hit a cushion or enter a pocket - five points or the value of the ball on
        const noCushion = this.options.shootOut && !shotData.getBallsPotted().length && !shotData.getLog().getEvents().some(event => event.type === 'cushion');
        if (noCushion) {
            shotPoints = Math.min(shotPoints, -SHOOTOUT_MIN_PENALTY, ballOnFoulValue(ballOn, shotData));
        }
        const ballsToRespot = getBallsToRespot(ballOn, shotData);
        const next = nextTurn(state, shotData, ballsUnpotted);
        const cueBallInHand = !!ballsToRespot.first('white');
        const points: [number, number] = [0, 0];
        points[player] = Math.max(0, shotPoints);
        points[1 - player] = Math.max(0, -shotPoints);
        const outcome = { points, ballsToRespot: ballsToRespot.toArray(), winner: null, message: null };

        // Snooker Shootout R13: with the black alone the first pot or infringement ends the frame (also the one of R17)
        const lastBlackFoul = this.options.shootOut && shotPoints < 0 && ballOn.kind === 'color' && ballOn.color === 'black';
        if (!next || lastBlackFoul) {
            return this.frameOver(outcome, context);
        }

        if (shotPoints >= 0) {
            return { ...outcome, choices: [{ state: snookerState(next), cueBallInHand }] };
        }

        if (this.options.shootOut) {
            const fouls: Foul[] = [...getFouls(ballOn, shotData), ...(noCushion ? [{ kind: 'noCushion' } as const] : [])];
            return { ...outcome, ...this.shootOutFoul(player, -shotPoints, next, fouls) };
        }

        const ballsBefore = new BallSet(shotData.getBallsPotted()).not('white').add(ballsUnpotted);
        const ballsAfter = new BallSet().add(ballsUnpotted).add(ballsToRespot.not('white'));
        const penaltyPointsRequired = needsSnookers(context.scores, getPointsRemaining(ballOn, ballsBefore))
            || needsSnookers([context.scores[0] + points[0], context.scores[1] + points[1]], getPointsRemaining(next.ballOn, ballsAfter));
        return { ...outcome, ...this.afterFoul(state, shotData, -shotPoints, next, cueBallInHand, penaltyPointsRequired) };
    }

    /**
     * The shot judged on the ball on, with the snooker behind the nominated ball (WPBSA S3 R12(b)(ii); Six Reds
     * Snooker R19(d)).
     *
     * @param ballsLeft the unpotted balls after the shot
     */
    private judged(state: SnookerState, shot: Shot<B>, ballsLeft: BallSet): SnookerShot<B> {
        const { ballOn } = state;
        const judged = judgedShot(shot, ballOn);
        if (ballOn.kind !== 'freeBall' && !(this.options.sixReds && ballOn.kind === 'anyColor')) {
            return judged;
        }
        const next = nextTurn(state, judged, ballsLeft);
        return judgedShot(shot, ballOn, leavesSnookerBehindNominatedBall(ballOn, judged, ballsLeft, next?.ballOn ?? null));
    }

    /**
     * The frame is over: the higher score wins; a tie - WPBSA S3 R4(b): the black re-spotted; Snooker Shootout R13,
     * R14: the blue ball decider.
     */
    private frameOver(outcome: Omit<ShotOutcome<SnookerState, B>, 'choices'>, context: RulesContext<B>): ShotOutcome<SnookerState, B> {
        const { points } = outcome;
        const scores = [context.scores[0] + points[0], context.scores[1] + points[1]];
        if (scores[0] === scores[1]) {
            return this.options.shootOut
                ? { ...outcome, ...this.blueDecider(scores[0], 'lastBlack', context) }
                : { ...outcome, ...this.respottedBlack(scores[0], context) };
        }
        return { ...outcome, winner: scores[0] > scores[1] ? 0 : 1, choices: [] };
    }

    /**
     * After a foul the other player decides: play from the position, let the offender play again from it, or - after
     * a miss (the ball on not hit first), at most MAX_MISSES times in a row, and not when a player needs penalty
     * points - put the balls back and let the offender play again. Six Reds Snooker R19(a), (b): five misses, the
     * warning after the fourth, at the fifth the cue ball from anywhere instead of putting the balls back; R19(c):
     * playing from the position ends the misses.
     */
    private afterFoul(state: SnookerState, shotData: SnookerShot, foulPoints: number, next: Turn, cueBallInHand: boolean, penaltyPointsRequired: boolean): Pick<ShotOutcome<SnookerState, B>, 'choices' | 'message'> {
        const { player: offender, missCount } = state;
        const incoming = 1 - offender;
        const inHand: CueBallZone | undefined = cueBallInHand ? 'D' : undefined;
        const { sixReds } = this.options;
        const maxMisses = sixReds ? SIX_REDS_MAX_MISSES : MAX_MISSES;
        const miss: MissCount = { count: missCount + 1, max: maxMisses };
        const options = getFoulOptions(state, shotData, next, cueBallInHand, missCount, penaltyPointsRequired, maxMisses, sixReds);
        const choices = options.map(({ kind, turn, settingCueBall }): ShotChoice<SnookerState, B> => {
            const { ballOn } = turn;
            switch (kind) {
                case 'incoming':
                    return { option: { kind: 'turn', player: incoming, how: 'plays', ballOn, inHand }, state: snookerState(turn), cueBallInHand: settingCueBall };
                case 'offenderAgain':
                    return { option: { kind: 'turn', player: offender, how: 'again', ballOn, inHand }, state: snookerState(turn), cueBallInHand: settingCueBall };
                case 'restore':
                    return { option: { kind: 'restore', player: offender, miss }, state: snookerState(turn, missCount + 1), cueBallInHand: settingCueBall, restoreBalls: true };
                case 'anywhere':
                    return { option: { kind: 'turn', player: incoming, how: 'plays', ballOn, inHand: 'anywhere', miss }, state: { ...snookerState(turn), inHandAnywhere: true }, cueBallInHand: true };
            }
        });

        // Six Reds Snooker R19(b): the warning after the fourth miss
        const missWarning = sixReds && missCount + 1 === maxMisses - 1 && options.some(option => option.kind === 'restore');
        return {
            choices,
            message: { kind: 'snookerFoul', offender, fouls: getFouls(state.ballOn, shotData), penalty: foulPoints, decides: true, inHandAnywhere: false, missWarning },
        };
    }

    /**
     * Snooker Shootout R15, R19: after every foul the incoming player has the cue ball in hand anywhere; no "play
     * again", no miss, no free ball (in hand a ball on can always be hit).
     */
    private shootOutFoul(offender: number, penalty: number, next: Turn, fouls: Foul[]): Pick<ShotOutcome<SnookerState, B>, 'choices' | 'message'> {
        const turn: Turn = { player: 1 - offender, ballOn: withoutFreeBall(next.ballOn) };
        return {
            choices: [{ state: { ...snookerState(turn), inHandAnywhere: true }, cueBallInHand: true }],
            message: { kind: 'snookerFoul', offender, fouls, penalty, decides: false, inHandAnywhere: true, missWarning: false },
        };
    }

    /**
     * Snooker Shootout R14: the blue on its spot, the cue ball from the D, the other balls off the table; a draw
     * decides who starts (instead of the lag), then the players take turns.
     */
    private blueDecider(score: number, after: 'timeUp' | 'lastBlack', context: RulesContext<B>): Pick<ShotOutcome<SnookerState, B>, 'ballsToRespot' | 'choices' | 'message'> {
        const first = Math.floor(context.random() * 2);
        const state: SnookerState = { ...colorOn(first, 'blue'), decider: { attempts: [0, 0], pots: [0, 0] } };
        return {
            ballsToRespot: [],
            choices: [{ state, cueBallInHand: true, respotOnly: new BallSet(context.balls).only('blue').add(context.cueBall).toArray() }],
            message: { kind: 'blueDecider', after, score, starter: first },
        };
    }

    /**
     * Snooker Shootout R14: one attempt - the blue potted directly, without touching a cushion away from the jaws of
     * the pocket; the position is set again for the next attempt. The decider ends when one player has potted more
     * from an equal number of attempts.
     */
    private deciderAttempt(state: SnookerState, shotData: Shot<B>): ShotOutcome<SnookerState, B> {
        const decider = state.decider!;
        const player = state.player;
        const potted = isDirectPot(shotData, 'blue');
        const attempts: [number, number] = [decider.attempts[0], decider.attempts[1]];
        const pots: [number, number] = [decider.pots[0], decider.pots[1]];
        attempts[player]++;
        if (potted) {
            pots[player]++;
        }
        const next = 1 - player;
        if (attempts[0] === attempts[1] && pots[0] !== pots[1]) {
            const winner = pots[0] > pots[1] ? 0 : 1;
            return {
                points: [0, 0],
                ballsToRespot: [],
                winner,
                choices: [],
                message: { kind: 'deciderAttempt', player, potted, pots, winner, next },
            };
        }
        return {
            points: [0, 0],
            ballsToRespot: [],
            winner: null,
            choices: [{
                state: { ...colorOn(next, 'blue'), decider: { attempts, pots } },
                cueBallInHand: true,
                restoreBalls: true,
            }],
            message: { kind: 'deciderAttempt', player, potted, pots, winner: null, next },
        };
    }

    /**
     * A tie at the end of the frame: the black is re-spotted and a drawn player plays it with the cue ball in hand;
     * the first score or foul decides the frame.
     */
    private respottedBlack(score: number, context: RulesContext<B>): Pick<ShotOutcome<SnookerState, B>, 'ballsToRespot' | 'choices' | 'message'> {
        const starter = Math.floor(context.random() * 2);
        return {
            ballsToRespot: new BallSet(context.balls).only('black').add(context.cueBall).toArray(),
            choices: [{ state: colorOn(starter, 'black'), cueBallInHand: true }],
            message: { kind: 'respottedBlack', score, starter },
        };
    }

    judge(state: SnookerState, shotData: Shot<B>): ShotJudgment {
        const points = getPoints(state.ballOn, judgedShot(shotData, state.ballOn));
        return points > 0 ? 'scoring' : points < 0 ? 'foul' : 'neutral';
    }

    isBallOn(state: SnookerState, ball: Ball): boolean {
        return isBallOn(state.ballOn, ball);
    }

    cueBallZone(state: SnookerState): CueBallZone {
        return state.inHandAnywhere ? 'anywhere' : 'D';
    }

    /**
     * The ball on is nominated after a red (any colour) and on a free ball (WPBSA S2 R12, S3 R12(a)); otherwise it
     * is known.
     */
    callOptions(state: SnookerState): CallOptions | null {
        return state.ballOn.kind === 'anyColor' || state.ballOn.kind === 'freeBall' ? { pocket: false, safety: false } : null;
    }

    /**
     * Free ball or snookered, touching ball, frame ball (the player at the table) and the snookers required.
     */
    getNotes(state: SnookerState, context: RulesContext<B>, phase: NotesPhase): [BoardNote[], BoardNote[]] {
        const { ballOn, player, decider } = state;
        const notes: [BoardNote[], BoardNote[]] = [[], []];
        if (decider) {
            // Snooker Shootout R14: the pots out of the attempts
            [0, 1].forEach(index => notes[index].push({ kind: 'deciderPots', pots: decider.pots[index], attempts: decider.attempts[index] }));
            return notes;
        }
        const unpotted = new BallSet(context.balls).unpotted();
        // with the cue ball in hand the player chooses the position
        const aiming = phase === 'aiming';

        if (ballOn.kind === 'freeBall') {
            notes[player].push({ kind: 'freeBall' });
        } else {
            const ballsOn = unpotted.filter(ball => ball.getBallType() !== 'white' && isBallOn(ballOn, ball));
            if (phase !== 'inHand' && ballsOn.count() > 0 && isSnookered(unpotted, ballsOn)) {
                notes[player].push({ kind: 'snookered' });
            }
        }
        if (aiming && getTouchingBalls(context.cueBall, context.balls).length > 0) {
            notes[player].push({ kind: 'touchingBall' });
        }

        const { scores } = context;
        const pointsRemaining = getPointsRemaining(ballOn, unpotted);
        if (isFrameBall(ballOn, scores[player], scores[1 - player], pointsRemaining)) {
            notes[player].push({ kind: 'frameBall' });
        }
        [getSnookersRequired(scores[0], scores[1], pointsRemaining), getSnookersRequired(scores[1], scores[0], pointsRemaining)].forEach((snookers, index) => {
            if (snookers > 0) {
                notes[index].push({ kind: 'snookersRequired', count: snookers });
            }
        });

        return notes;
    }
}
