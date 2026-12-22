import type { BallColor, SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import { SnookrRule } from './SnookrRule';
import { SnookrRuleExpectingAnyColor } from './SnookrRuleExpectingAnyColor';
import { SnookrRuleExpectingColor } from './SnookrRuleExpectingColor';
import { SnookrRuleExpectingRed } from './SnookrRuleExpectingRed';
import { SnookrRuleFrameOver } from './SnookrRuleFrameOver';
import { SnookrRuleFreeBall } from './SnookrRuleFreeBall';
import type { BoardNote, CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotOutcome, SnookrRuleset } from './SnookrRuleset';
import type { SnookrShotData } from './SnookrShotData';
import { getFoulOptions, MAX_MISSES } from './snookrFoulOptions';
import { getPointsRemaining, getSnookersRequired, isFrameBall } from './snookrFrameInfo';
import { describeBallOn, describeFoul } from './snookrTexts';
import { applyPlayingAway, getTouchingBalls } from './snookrTouchingBall';

export interface SnookerState extends FrameState {
    /** The ball on */
    readonly rule: SnookrRule;
    /** Misses in a row after which the balls were put back */
    readonly missCount: number;
}

function snookerState(rule: SnookrRule, missCount = 0): SnookerState {
    return { player: rule.getPlayer(), rule, missCount };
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
        const { rule } = state;
        applyPlayingAway(rule, shotData);

        const ballsUnpotted = context.balls.unpotted();
        if (rule instanceof SnookrRuleFreeBall) {
            shotData.setFreeBallSnooker(rule.leavesSnookerBehindNominatedBall(shotData, ballsUnpotted, rule.getFollowingRule(shotData, ballsUnpotted)));
        }
        const shotPoints = rule.getPoints(shotData);
        const ballsToRespot = rule.getBallsToUnpot(shotData);
        const nextRule = rule.getFollowingRule(shotData, ballsUnpotted);
        const cueBallInHand = !!ballsToRespot.first('white');
        const player = rule.getPlayer();
        const points: [number, number] = [0, 0];
        points[player] = Math.max(0, shotPoints);
        points[1 - player] = Math.max(0, -shotPoints);
        const outcome = { points, ballsToRespot, winner: null, question: null };

        if (nextRule instanceof SnookrRuleFrameOver) {
            const scores = [context.scores[0] + points[0], context.scores[1] + points[1]];
            if (scores[0] === scores[1]) {
                return { ...outcome, ...this.respottedBlack(scores[0], context) };
            }
            return { ...outcome, winner: scores[0] > scores[1] ? 0 : 1, choices: [] };
        }

        if (shotPoints >= 0) {
            return { ...outcome, choices: [{ label: '', state: snookerState(nextRule), cueBallInHand }] };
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
     * points - put the balls back and let the offender play again.
     */
    private afterFoul(state: SnookerState, shotData: SnookrShotData, foulPoints: number, nextRule: SnookrRule, cueBallInHand: boolean, penaltyPointsRequired: boolean, context: RulesContext): Pick<ShotOutcome<SnookerState>, 'choices' | 'question'> {
        const { rule, missCount } = state;
        const offender = rule.getPlayer();
        const [offenderName, incomingName] = [context.names[offender], context.names[1 - offender]];
        const ballInHand = cueBallInHand ? ', bila w ręku' : '';
        const choices = getFoulOptions(rule, shotData, nextRule, cueBallInHand, missCount, penaltyPointsRequired).map((option): ShotChoice<SnookerState> => {
            switch (option.kind) {
                case 'incoming':
                    return { label: `${incomingName} gra: ${describeBallOn(option.rule)}${ballInHand}`, state: snookerState(option.rule), cueBallInHand: option.settingCueBall };
                case 'offenderAgain':
                    return { label: `${offenderName} gra ponownie z tej pozycji: ${describeBallOn(option.rule)}${ballInHand}`, state: snookerState(option.rule), cueBallInHand: option.settingCueBall };
                case 'restore':
                    return { label: `Miss ${missCount + 1}/${MAX_MISSES}: bile wracają, ${offenderName} gra ponownie`, state: snookerState(option.rule, missCount + 1), cueBallInHand: option.settingCueBall, restoreBalls: true };
            }
        });

        return {
            choices,
            question: {
                title: `Faul: ${offenderName} · decyduje ${incomingName}`,
                description: `${describeFoul(rule, shotData)}.\n${incomingName}: +${foulPoints} pkt`,
            },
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

    cueBallZone(): CueBallZone {
        return 'D';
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
        const { rule, player } = state;
        const notes: [BoardNote[], BoardNote[]] = [[], []];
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
