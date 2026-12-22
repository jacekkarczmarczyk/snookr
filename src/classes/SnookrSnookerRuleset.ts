import type { BallColor, SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFrameOver } from './SnookrRuleFrameOver';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import type { BoardNote, CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotClock, ShotOutcome, SnookrRuleset } from './SnookrRuleset';
import { SnookrShotData } from './SnookrShotData';
import { getFoulOptions, MAX_MISSES, withoutFreeBall } from './snookrFoulOptions';
import { getPointsRemaining, getSnookersRequired, isFrameBall } from './snookrFrameInfo';
import { describeBallOn, describeFoul, TIME_FOUL } from './snookrTexts';
import { applyPlayingAway, getTouchingBalls } from './snookrTouchingBall';

export interface SnookerState extends FrameState {
    /** The ball on */
    readonly rule: SnookrRule;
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

function snookerState(rule: SnookrRule, missCount = 0): SnookerState {
    return { player: rule.getPlayer(), rule, missCount };
}

/** A cushion hit this close to where the ball dropped (in ball radii) is a hit of the jaws of the pocket */
const JAW_REACH = 4;

/**
 * Snooker Shootout R14: the ball potted directly - hit first, alone in the pocket, without a cushion away from the
 * jaws of its pocket.
 */
function isDirectPot(shotData: SnookrShotData, color: BallColor): boolean {
    const first = shotData.getFirstTouched();
    const potted = shotData.getBallsPotted();
    const ball = potted.first();
    if (!first || first.getBallType() !== color || potted.count() !== 1 || !ball || ball.getBallType() !== color) {
        return false;
    }
    return shotData.getLog().getEvents().every(event => event.type !== 'cushion' || event.ball !== ball
        || event.position.getDistance(ball.getPosition()) <= ball.getBallRadius() * JAW_REACH);
}

/**
 * A player cannot draw level with the points left on the table (needs snookers).
 */
function needsSnookers([score0, score1]: [number, number], pointsRemaining: number): boolean {
    return getSnookersRequired(score0, score1, pointsRemaining) > 0 || getSnookersRequired(score1, score0, pointsRemaining) > 0;
}

/**
 * Rules of snooker (the per-shot rules are the SnookrRule classes): the choice after a foul with the miss rule, the
 * re-spotted black after a tie, the indicators of the position.
 */
export class SnookrSnookerRuleset implements SnookrRuleset<SnookerState> {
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
     * incoming player plays from in hand anywhere; in the decider the attempt is lost.
     */
    timeFoul(state: SnookerState, context: RulesContext): ShotOutcome<SnookerState> {
        const noShot = new SnookrShotData([], null);
        if (state.decider) {
            return this.deciderAttempt(state, noShot, context);
        }
        const { rule } = state;
        const penalty = Math.max(SHOOTOUT_MIN_PENALTY, -rule.getBallOnFoulValue(noShot));
        const points: [number, number] = [0, 0];
        points[1 - rule.getPlayer()] = penalty;
        const nextRule = rule.getFollowingRule(noShot, context.balls.unpotted());
        return { points, ballsToRespot: new SnookrBallSet(), winner: null, ...this.shootOutFoul(rule, penalty, nextRule, TIME_FOUL, context) };
    }

    /**
     * Snooker Shootout R1, R14: the time is up - the higher score wins the frame; equal scores go to the blue ball
     * decider.
     */
    timeUp(state: SnookerState, context: RulesContext): ShotOutcome<SnookerState> {
        if (state.decider) {
            // the decider after the last black goes on without the frame clock
            return { points: [0, 0], ballsToRespot: new SnookrBallSet(), winner: null, choices: [{ label: '', state, cueBallInHand: true }], question: null };
        }
        const [score0, score1] = context.scores;
        if (score0 === score1) {
            return { points: [0, 0], winner: null, ...this.blueDecider(score0, 'Koniec czasu', context) };
        }
        const winner = score0 > score1 ? 0 : 1;
        return {
            points: [0, 0],
            ballsToRespot: new SnookrBallSet(),
            winner,
            choices: [],
            question: { title: `Koniec czasu · ${score0}:${score1}`, description: `Frejma wygrywa ${context.names[winner]}.` },
        };
    }

    /**
     * The frame starts with a red; a game without reds (e.g. the black ball game) starts with the lowest colour on
     * the table.
     */
    startFrame(breaker: number, balls: SnookrBallSet): SnookerState {
        if (balls.only('red').count()) {
            return snookerState(new SnookrRuleExpectingRed(breaker));
        }

        const colors: BallColor[] = ['yellow', 'green', 'brown', 'blue', 'pink', 'black'];
        const color = colors.find(color => balls.only(color).count()) ?? 'black';
        return snookerState(new SnookrRuleExpectingColor(breaker, color));
    }

    evaluate(state: SnookerState, shotData: SnookrShotData, context: RulesContext): ShotOutcome<SnookerState> {
        if (state.decider) {
            return this.deciderAttempt(state, shotData, context);
        }
        const { rule } = state;
        applyPlayingAway(rule, shotData);

        const ballsUnpotted = context.balls.unpotted();
        if (rule instanceof SnookrRuleFreeBall || (this.options.sixReds && rule instanceof SnookrRuleExpectingAnyColor)) {
            // WPBSA S3 R12(b)(ii); Six Reds Snooker R19(d): no snooker behind the nominated ball
            shotData.setFreeBallSnooker(rule.leavesSnookerBehindNominatedBall(shotData, ballsUnpotted, rule.getFollowingRule(shotData, ballsUnpotted)));
        }
        let shotPoints = rule.getPoints(shotData);
        // Snooker Shootout R17: some ball must hit a cushion or enter a pocket - five points or the value of the ball on
        const noCushion = this.options.shootOut && !shotData.getBallsPotted().count() && !shotData.getLog().getEvents().some(event => event.type === 'cushion');
        if (noCushion) {
            shotPoints = Math.min(shotPoints, -SHOOTOUT_MIN_PENALTY, rule.getBallOnFoulValue(shotData));
        }
        const ballsToRespot = rule.getBallsToUnpot(shotData);
        const nextRule = rule.getFollowingRule(shotData, ballsUnpotted);
        const cueBallInHand = !!ballsToRespot.first('white');
        const player = rule.getPlayer();
        const points: [number, number] = [0, 0];
        points[player] = Math.max(0, shotPoints);
        points[1 - player] = Math.max(0, -shotPoints);
        const outcome = { points, ballsToRespot, winner: null, question: null };

        // Snooker Shootout R13: with the black alone the first pot or infringement ends the frame (also the one of R17)
        const lastBlackFoul = this.options.shootOut && shotPoints < 0 && rule instanceof SnookrRuleExpectingColor && rule.getExpectedColor() === 'black';
        if (nextRule instanceof SnookrRuleFrameOver || lastBlackFoul) {
            const scores = [context.scores[0] + points[0], context.scores[1] + points[1]];
            if (scores[0] === scores[1]) {
                // Snooker Shootout R13, R14: the last black ends the frame, a tie goes to the blue ball decider
                return this.options.shootOut
                    ? { ...outcome, ...this.blueDecider(scores[0], 'Remis po ostatniej czarnej', context) }
                    : { ...outcome, ...this.respottedBlack(scores[0], context) };
            }
            return { ...outcome, winner: scores[0] > scores[1] ? 0 : 1, choices: [] };
        }

        if (shotPoints >= 0) {
            return { ...outcome, choices: [{ label: '', state: snookerState(nextRule), cueBallInHand }] };
        }

        if (this.options.shootOut) {
            const reason = noCushion && rule.getPoints(shotData) >= 0 ? 'Żadna bila nie doszła do bandy ani do łuzy' : describeFoul(rule, shotData);
            return { ...outcome, ...this.shootOutFoul(rule, -shotPoints, nextRule, reason, context) };
        }

        const ballsBefore = new SnookrBallSet().add(ballsUnpotted).add(shotData.getBallsPotted().not('white'));
        const ballsAfter = new SnookrBallSet().add(ballsUnpotted).add(ballsToRespot.not('white'));
        const penaltyPointsRequired = needsSnookers(context.scores, getPointsRemaining(rule, ballsBefore))
            || needsSnookers([context.scores[0] + points[0], context.scores[1] + points[1]], getPointsRemaining(nextRule, ballsAfter));
        return { ...outcome, ...this.afterFoul(state, shotData, -shotPoints, nextRule, cueBallInHand, penaltyPointsRequired, context) };
    }

    /**
     * After a foul the other player decides: play from the position, let the offender play again from it, or - after
     * a miss (the ball on not hit first), at most MAX_MISSES times in a row, and not when a player needs penalty
     * points - put the balls back and let the offender play again. Six Reds Snooker R19(a), (b): five misses, the
     * warning after the fourth, at the fifth the cue ball from anywhere instead of putting the balls back; R19(c):
     * playing from the position ends the misses.
     */
    private afterFoul(state: SnookerState, shotData: SnookrShotData, foulPoints: number, nextRule: SnookrRule, cueBallInHand: boolean, penaltyPointsRequired: boolean, context: RulesContext): Pick<ShotOutcome<SnookerState>, 'choices' | 'question'> {
        const { rule, missCount } = state;
        const offender = rule.getPlayer();
        const [offenderName, incomingName] = [context.names[offender], context.names[1 - offender]];
        const ballInHand = cueBallInHand ? ', bila w ręku' : '';
        const { sixReds } = this.options;
        const maxMisses = sixReds ? SIX_REDS_MAX_MISSES : MAX_MISSES;
        const options = getFoulOptions(rule, shotData, nextRule, cueBallInHand, missCount, penaltyPointsRequired, maxMisses, sixReds);
        const choices = options.map((option): ShotChoice<SnookerState> => {
            switch (option.kind) {
                case 'incoming':
                    return { label: `${incomingName} gra: ${describeBallOn(option.rule)}${ballInHand}`, state: snookerState(option.rule), cueBallInHand: option.settingCueBall };
                case 'offenderAgain':
                    return { label: `${offenderName} gra ponownie z tej pozycji: ${describeBallOn(option.rule)}${ballInHand}`, state: snookerState(option.rule), cueBallInHand: option.settingCueBall };
                case 'restore':
                    return { label: `Miss ${missCount + 1}/${maxMisses}: bile wracają, ${offenderName} gra ponownie`, state: snookerState(option.rule, missCount + 1), cueBallInHand: option.settingCueBall, restoreBalls: true };
                case 'anywhere':
                    return { label: `Miss ${missCount + 1}/${maxMisses}: ${incomingName} gra z białą w ręku na całym stole: ${describeBallOn(option.rule)}`, state: { ...snookerState(option.rule), inHandAnywhere: true }, cueBallInHand: true };
            }
        });

        // Six Reds Snooker R19(b): the warning after the fourth miss
        const warning = sixReds && missCount + 1 === maxMisses - 1 && options.some(option => option.kind === 'restore')
            ? `\nOstrzeżenie: przy kolejnym missie ${incomingName} może zagrać białą z dowolnego miejsca.`
            : '';
        return {
            choices,
            question: {
                title: `Faul: ${offenderName} · decyduje ${incomingName}`,
                description: `${describeFoul(rule, shotData)}.\n${incomingName}: +${foulPoints} pkt${warning}`,
            },
        };
    }

    /**
     * Snooker Shootout R15, R19: after every foul the incoming player has the cue ball in hand anywhere; no "play
     * again", no miss, no free ball (in hand a ball on can always be hit).
     */
    private shootOutFoul(rule: SnookrRule, penalty: number, nextRule: SnookrRule, reason: string, context: RulesContext): Pick<ShotOutcome<SnookerState>, 'choices' | 'question'> {
        const offender = rule.getPlayer();
        const incoming = 1 - offender;
        const next = withoutFreeBall(nextRule).forPlayer(incoming);
        return {
            choices: [{ label: 'Graj', state: { ...snookerState(next), inHandAnywhere: true }, cueBallInHand: true }],
            question: {
                title: `Faul: ${context.names[offender]}`,
                description: `${reason}.\n${context.names[incoming]}: +${penalty} pkt, bila w ręku na całym stole`,
            },
        };
    }

    /**
     * Snooker Shootout R14: the blue on its spot, the cue ball from the D, the other balls off the table; a draw
     * decides who starts (instead of the lag), then the players take turns.
     */
    private blueDecider(score: number, title: string, context: RulesContext): Pick<ShotOutcome<SnookerState>, 'ballsToRespot' | 'choices' | 'question'> {
        const first = Math.floor(Math.random() * 2);
        const state: SnookerState = { ...snookerState(new SnookrRuleExpectingColor(first, 'blue')), decider: { attempts: [0, 0], pots: [0, 0] } };
        return {
            ballsToRespot: new SnookrBallSet(),
            choices: [{ label: 'Graj', state, cueBallInHand: true, respotOnly: new SnookrBallSet().add(context.balls.only('blue')).add(context.cueBall) }],
            question: {
                title: `${title} · ${score}:${score} · dogrywka na niebieską`,
                description: `Niebieska na swoim miejscu, biała z D, na zmianę po jednej próbie. Wygrywa, kto przy równej liczbie prób wbije więcej razy.\nLosowanie: zaczyna ${context.names[first]}.`,
            },
        };
    }

    /**
     * Snooker Shootout R14: one attempt - the blue potted directly, without touching a cushion away from the jaws of
     * the pocket; the position is set again for the next attempt. The decider ends when one player has potted more
     * from an equal number of attempts.
     */
    private deciderAttempt(state: SnookerState, shotData: SnookrShotData, context: RulesContext): ShotOutcome<SnookerState> {
        const decider = state.decider!;
        const player = state.player;
        const potted = isDirectPot(shotData, 'blue');
        const attempts: [number, number] = [decider.attempts[0], decider.attempts[1]];
        const pots: [number, number] = [decider.pots[0], decider.pots[1]];
        attempts[player]++;
        if (potted) {
            pots[player]++;
        }
        const name = context.names[player];
        const result = `${name}: ${potted ? 'wbita' : 'niewbita'} · ${pots[0]}:${pots[1]}`;
        if (attempts[0] === attempts[1] && pots[0] !== pots[1]) {
            const winner = pots[0] > pots[1] ? 0 : 1;
            return {
                points: [0, 0],
                ballsToRespot: new SnookrBallSet(),
                winner,
                choices: [],
                question: { title: `Dogrywka: ${result}`, description: `Frejma wygrywa ${context.names[winner]}.` },
            };
        }
        const next = 1 - player;
        return {
            points: [0, 0],
            ballsToRespot: new SnookrBallSet(),
            winner: null,
            choices: [{
                label: 'Graj',
                state: { ...snookerState(new SnookrRuleExpectingColor(next, 'blue')), decider: { attempts, pots } },
                cueBallInHand: true,
                restoreBalls: true,
            }],
            question: { title: `Dogrywka: ${result}`, description: `Próbuje ${context.names[next]}.` },
        };
    }

    /**
     * A tie at the end of the frame: the black is re-spotted and a drawn player plays it with the cue ball in hand;
     * the first score or foul decides the frame.
     */
    private respottedBlack(score: number, context: RulesContext): Pick<ShotOutcome<SnookerState>, 'ballsToRespot' | 'choices' | 'question'> {
        const rule = new SnookrRuleExpectingColor(Math.floor(Math.random() * 2), 'black');
        return {
            ballsToRespot: context.balls.only('black').add(context.cueBall),
            choices: [{ label: 'Graj', state: snookerState(rule), cueBallInHand: true }],
            question: {
                title: `Remis ${score}:${score} · gra o czarną`,
                description: `Czarna wraca na swoje miejsce. Losowanie: zaczyna ${context.names[rule.getPlayer()]}, z bilą w ręku.\nWbicie albo faul kończy frejma.`,
            },
        };
    }

    judge(state: SnookerState, shotData: SnookrShotData): 'scoring' | 'foul' | 'neutral' {
        const points = state.rule.getPoints(shotData);
        return points > 0 ? 'scoring' : points < 0 ? 'foul' : 'neutral';
    }

    isBallOn(state: SnookerState, ball: SnookrBall): boolean {
        return state.rule.isBallOn(ball);
    }

    cueBallZone(state: SnookerState): CueBallZone {
        return state.inHandAnywhere ? 'anywhere' : 'D';
    }

    /**
     * The ball on is nominated after a red (any colour) and on a free ball (WPBSA S2 R12, S3 R12(a)); otherwise it
     * is known.
     */
    callOptions(state: SnookerState): CallOptions | null {
        return state.rule instanceof SnookrRuleExpectingAnyColor || state.rule instanceof SnookrRuleFreeBall ? { pocket: false, safety: false } : null;
    }

    /**
     * Free ball or snookered, touching ball, frame ball (the player at the table) and the snookers required.
     */
    getNotes(state: SnookerState, context: RulesContext, phase: NotesPhase): [BoardNote[], BoardNote[]] {
        const { rule, player, decider } = state;
        const notes: [BoardNote[], BoardNote[]] = [[], []];
        if (decider) {
            // Snooker Shootout R14: the pots out of the attempts
            [0, 1].forEach(index => notes[index].push({ text: 'Niebieska:', value: `${decider.pots[index]}/${decider.attempts[index]}`, tone: index === player ? 'gold' : undefined }));
            return notes;
        }
        const unpotted = context.balls.unpotted();
        // with the cue ball in hand the player chooses the position
        const aiming = phase === 'aiming';

        if (rule instanceof SnookrRuleFreeBall) {
            notes[player].push({ text: 'Free ball', tone: 'good' });
        } else {
            const ballsOn = unpotted.filter(ball => ball.getBallType() !== 'white' && rule.isBallOn(ball));
            if (phase !== 'inHand' && ballsOn.count() > 0 && SnookrRule.isSnookered(unpotted, ballsOn)) {
                notes[player].push({ text: 'Snooker', tone: 'warning' });
            }
        }
        if (aiming && getTouchingBalls(context.cueBall, context.balls).length > 0) {
            notes[player].push({ text: 'Bila styczna', tone: 'warning' });
        }

        const { scores } = context;
        const pointsRemaining = getPointsRemaining(rule, unpotted);
        if (isFrameBall(rule, scores[player], scores[1 - player], pointsRemaining)) {
            notes[player].push({ text: 'Frame ball', tone: 'gold' });
        }
        [getSnookersRequired(scores[0], scores[1], pointsRemaining), getSnookersRequired(scores[1], scores[0], pointsRemaining)].forEach((snookers, index) => {
            if (snookers > 0) {
                notes[index].push({ text: 'Potrzebne snookery:', value: snookers });
            }
        });

        return notes;
    }
}
