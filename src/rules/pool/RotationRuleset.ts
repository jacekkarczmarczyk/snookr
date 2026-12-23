import type { Ball } from '../ball';
import { BallSet } from '../BallSet';
import type { BoardNote, BreakShortfall, Foul, RulesMessage } from '../messages';
import type { CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotJudgment, ShotOutcome, Ruleset } from '../Ruleset';
import type { Shot } from '../Shot';
import { choice, isCueBallPotted, pottedObjectBalls, withValue } from './common';
import { numberOf, objectNumbers } from './pool';
import type { PoolEnvironment } from './pool';

/**
 * What differs between the rotation games (lowest ball first). Source: WPA Rules of Play (2026), sections 5
 * (9-Ball) and 6 (10-Ball), Playing Regulations (2026-10-21), Regulation 16.
 */
export interface RotationOptions {
    /** The ball that wins the rack */
    moneyBall: number;
    /** Shots are called, without a safety call (WPA 6.5) */
    callShot: boolean;
    /** The money ball wins whenever it is legally pocketed (WPA 5.5); otherwise only as the last ball (WPA 6.7) */
    earlyMoneyBallWins: boolean;
    /** Where the cue ball is placed for the break: the kitchen (WPA 5.3(a), 6.3(a)) or the break box of tournaments */
    breakZone: CueBallZone;
    /** Three object balls pocketed or over the head string on the break (WPA 5.3(c), Regulation 16) */
    threeBallBreak: boolean;
}

/**
 * WPA 5: 9-Ball, without the three-ball rule of 5.3(c): with the physics of the game two of three strongest breaks do not
 * pass it (SNKR-122), so the players turn it on (nineBall)
 */
export const WPA_NINE_BALL: RotationOptions = { moneyBall: 9, callShot: false, earlyMoneyBallWins: true, breakZone: 'kitchen', threeBallBreak: false };

/**
 * 9-Ball with the rules of the break of the event, each on its own: the break box (not in the WPA rules; World Nineball
 * Tour Event Rules 2026, "Break Box": all its events) and the three-ball rule (WPA ranking events, Regulation 16)
 */
export function nineBall({ breakBox, threeBalls }: { breakBox: boolean; threeBalls: boolean }): RotationOptions {
    return { ...WPA_NINE_BALL, breakZone: breakBox ? 'breakBox' : 'kitchen', threeBallBreak: threeBalls };
}

/** WPA 6: 10-Ball (no early ten) */
export const WPA_TEN_BALL: RotationOptions = { moneyBall: 10, callShot: true, earlyMoneyBallWins: false, breakZone: 'kitchen', threeBallBreak: false };

/** 10-Ball where the 10 pocketed on a called shot wins at any time */
export const TEN_BALL_EARLY_TEN: RotationOptions = { ...WPA_TEN_BALL, earlyMoneyBallWins: true };

export interface RotationState extends FrameState {
    readonly player: number;
    readonly breaker: number;
    readonly isBreak: boolean;
    /** The lowest numbered ball on the table: the ball to hit first */
    readonly ballOn: number;
    readonly inHand: CueBallZone | null;
    /** The shot right after a legal break may be a push out (WPA 5.4, 6.4) */
    readonly pushOutAllowed: boolean;
    /** Fouls in a row of each player, without a legal shot in between (WPA 3.13) */
    readonly fouls: readonly [number, number];
}

interface ShotSummary {
    cueBallPotted: boolean;
    potted: number[];
    first: Ball | null;
    moneyBallPotted: boolean;
    /** Object balls on the table before the shot */
    before: number[];
}

/**
 * Rules of the rotation games: 9-ball and 10-ball.
 */
export class RotationRuleset<B extends Ball = Ball> implements Ruleset<RotationState, B> {
    constructor(private readonly options: RotationOptions, private readonly env: PoolEnvironment) {
    }

    startFrame(breaker: number, balls: readonly B[]): RotationState {
        return {
            player: breaker,
            breaker,
            isBreak: true,
            ballOn: Math.min(...objectNumbers(new BallSet(balls).unpotted())),
            // WPA 5.3(a), 6.3(a): the cue ball in hand above the head string
            inHand: this.options.breakZone,
            pushOutAllowed: false,
            fouls: [0, 0],
        };
    }

    evaluate(state: RotationState, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<RotationState, B> {
        const shot = this.readShot(shotData, context);
        const foul = this.findFoul(state, shot, shotData);
        const pushOut = state.pushOutAllowed && !!shotData.getCall()?.pushOut;
        const illegalBreak = foul ? null : this.findIllegalBreak(state, shot, shotData, context);
        // WPA 5.6, 6.8: the money ball is spotted when pocketed on a foul or a push out, or not as the winning ball;
        // Regulation 16(5): or on an illegal break
        const wins = !illegalBreak && this.wins(state, shot, shotData, foul, pushOut);
        const respotMoneyBall = shot.moneyBallPotted && !wins;
        const ballsToRespot = respotMoneyBall ? context.balls.filter(ball => numberOf(ball) === this.options.moneyBall) : [];
        const left = objectNumbers(new BallSet(context.balls).unpotted().add(ballsToRespot));
        const ballOn = left.length ? Math.min(...left) : this.options.moneyBall;
        const next = (player: number, inHand: CueBallZone | null, fouls: readonly [number, number]): RotationState => ({
            ...state, player, isBreak: false, ballOn, inHand, pushOutAllowed: false, fouls,
        });
        const player = state.player;
        const incoming = 1 - player;
        const result = (choices: ShotChoice<RotationState, B>[], message: RulesMessage | null = null): ShotOutcome<RotationState, B> =>
            ({ points: [0, 0], ballsToRespot, winner: null, choices, message });

        if (foul) {
            return this.afterFoul(state, foul, ballOn, ballsToRespot);
        }

        const fouls = withValue(state.fouls, player, 0);
        if (wins) {
            return { ...result([choice(next(player, null, fouls))]), winner: player };
        }

        if (pushOut) {
            // WPA 5.4, 6.4: after a push out without a foul the other player chooses who shoots
            return result([
                choice(next(incoming, null, fouls), { kind: 'turn', player: incoming, how: 'fromPosition' }),
                choice(next(player, null, fouls), { kind: 'turn', player, how: 'again' }),
            ], { kind: 'pushOut', decides: incoming });
        }

        if (illegalBreak) {
            // Regulation 16(2)-(4): the other player accepts the table, without a push out, or hands the shot back to the
            // breaker, who may push out
            return result([
                choice(next(incoming, null, fouls), { kind: 'turn', player: incoming, how: 'fromPosition' }),
                choice({ ...next(player, null, fouls), pushOutAllowed: true }, { kind: 'turn', player, how: 'again' }),
            ], { kind: 'illegalBreak', decides: incoming, shortfall: illegalBreak });
        }

        if (state.isBreak) {
            // WPA 5.4, 6.4: a push out is possible on the next shot; a pot on the break continues
            const afterBreak = (nextPlayer: number): RotationState => ({ ...next(nextPlayer, null, fouls), pushOutAllowed: true });
            return result([choice(afterBreak(shot.potted.length ? player : incoming))]);
        }

        if (!shot.potted.length) {
            // WPA 5.5: no pot - the incoming player plays from the position left
            return result([choice(next(incoming, null, fouls))]);
        }
        if (this.options.callShot && !this.calledShotMade(shot, shotData)) {
            // WPA 6.6: a ball pocketed without making the called shot - the other player chooses who shoots
            return result([
                choice(next(incoming, null, fouls), { kind: 'turn', player: incoming, how: 'plays' }),
                choice(next(player, null, fouls), { kind: 'turn', player, how: 'continues' }),
            ], { kind: 'uncalledPot', decides: incoming });
        }
        // WPA 5.5, 6.7: a legal pot continues
        return result([choice(next(player, null, fouls))]);
    }

    /**
     * The shot clock ran out: a standard foul (WPA 3.14).
     */
    timeFoul(state: RotationState): ShotOutcome<RotationState, B> {
        return this.afterFoul(state, { kind: 'time' }, state.ballOn, []);
    }

    /**
     * WPA 5.7, 6.9: the incoming player has the cue ball in hand anywhere; WPA 5.8, 6.10: three fouls in a row lose
     * the rack.
     */
    private afterFoul(state: RotationState, foul: Foul, ballOn: number, ballsToRespot: readonly B[]): ShotOutcome<RotationState, B> {
        const player = state.player;
        const incoming = 1 - player;
        const fouls = withValue(state.fouls, player, state.fouls[player] + 1);
        const next = (inHand: CueBallZone | null): RotationState => ({ ...state, player: incoming, isBreak: false, ballOn, inHand, pushOutAllowed: false, fouls });
        if (fouls[player] >= 3) {
            return { points: [0, 0], ballsToRespot, winner: incoming, choices: [choice(next(null))], message: null };
        }
        return {
            points: [0, 0],
            ballsToRespot,
            winner: null,
            choices: [choice(next('anywhere'), { kind: 'turn', player: incoming, how: 'plays', inHand: 'anywhere' })],
            message: { kind: 'poolFoul', offender: player, foul, decides: null, foulsInRow: fouls[player] },
        };
    }

    judge(state: RotationState, shotData: Shot<B>): ShotJudgment {
        const potted = shotData.getBallsPotted().map(numberOf);
        const first = shotData.getFirstTouched();
        if (potted.includes(0) || (first && !this.isBallOn(state, first) && !shotData.getCall()?.pushOut)) {
            return 'foul';
        }
        return potted.length ? 'scoring' : 'neutral';
    }

    isBallOn(state: RotationState, ball: Ball): boolean {
        return numberOf(ball) === state.ballOn;
    }

    cueBallZone(state: RotationState): CueBallZone {
        return state.inHand ?? 'anywhere';
    }

    canPushOut(state: RotationState): boolean {
        return state.pushOutAllowed;
    }

    /**
     * WPA 6.5: the ball and the pocket, no "safety" call at 10-ball; the break is not called.
     */
    callOptions(state: RotationState): CallOptions | null {
        return this.options.callShot && !state.isBreak ? { pocket: true, safety: false } : null;
    }

    getNotes(state: RotationState, _context: RulesContext<B>, phase: NotesPhase): [BoardNote[], BoardNote[]] {
        const notes: [BoardNote[], BoardNote[]] = [[], []];
        const current = notes[state.player];
        current.push(state.isBreak ? { kind: 'break' } : { kind: 'ballOn', number: state.ballOn });
        if (state.pushOutAllowed && phase !== 'rolling') {
            current.push({ kind: 'pushOutAllowed' });
        }
        [0, 1].forEach(player => {
            if (state.fouls[player] === 2) {
                // WPA 3.13: the player on two fouls is warned
                notes[player].push({ kind: 'twoFoulsInRow' });
            }
        });
        return notes;
    }

    private readShot(shotData: Shot<B>, context: RulesContext<B>): ShotSummary {
        const pottedBalls = pottedObjectBalls(shotData, context.cueBall);
        const potted = pottedBalls.map(numberOf);
        return {
            cueBallPotted: isCueBallPotted(shotData, context.cueBall),
            potted,
            first: shotData.getFirstTouched(),
            moneyBallPotted: potted.includes(this.options.moneyBall),
            before: objectNumbers(new BallSet(context.balls).unpotted().add(pottedBalls)),
        };
    }

    /**
     * The foul of the shot: the cue ball potted (WPA 3.1), not the lowest ball first (3.2), no rail after contact
     * without a pot (3.3), a break without a pot and four balls to the rails (5.3(b), 6.3(b)). On a push out 3.2
     * and 3.3 are suspended (5.4, 6.4).
     */
    private findFoul(state: RotationState, shot: ShotSummary, shotData: Shot<B>): Foul | null {
        if (shot.cueBallPotted) {
            return { kind: 'cueBallPotted' };
        }
        if (state.pushOutAllowed && shotData.getCall()?.pushOut) {
            return null;
        }
        if (!shot.first) {
            return { kind: 'noBallHit' };
        }
        if (!this.isBallOn(state, shot.first)) {
            return { kind: 'wrongBallFirst', hit: shot.first, ballOn: { kind: 'number', number: state.ballOn } };
        }
        const log = shotData.getLog();
        if (state.isBreak) {
            const toRails = new Set([...log.getObjectBallsToCushion(), ...shotData.getBallsPotted()]).size;
            return shot.potted.length || toRails >= 4 ? null : { kind: 'breakRails', reached: toRails, required: 4 };
        }
        if (!shot.potted.length && !log.isRailAfterContact()) {
            return { kind: 'noRailAfterContact' };
        }
        return null;
    }

    /**
     * Regulation 16(1): three object balls pocketed or over the head string (the centre goes beyond it at any time of the
     * shot), or a combination of both; null when there are enough of them or the rule is not played.
     */
    private findIllegalBreak(state: RotationState, shot: ShotSummary, shotData: Shot<B>, context: RulesContext<B>): BreakShortfall | null {
        if (!state.isBreak || !this.options.threeBallBreak) {
            return null;
        }
        const { table } = this.env;
        const log = shotData.getLog();
        const over = context.balls.filter(ball => {
            const reach = ball === context.cueBall || shot.potted.includes(numberOf(ball)) ? null : log.getReach(ball);
            return reach && [reach.minY, reach.maxY].some(y => table.along({ getX: () => reach.minX, getY: () => y }) < table.headString);
        }).length;
        const reached = shot.potted.length + over;
        return reached >= 3 ? null : { unit: 'headString', reached, required: 3 };
    }

    /**
     * The money ball legally pocketed: at any time (WPA 5.5), or on a called shot as the last ball (WPA 6.7).
     */
    private wins(state: RotationState, shot: ShotSummary, shotData: Shot<B>, foul: Foul | null, pushOut: boolean): boolean {
        if (!shot.moneyBallPotted || foul || pushOut) {
            return false;
        }
        if (!this.options.callShot) {
            return true;
        }
        if (state.isBreak) {
            // WPA 6.5: the break is not called, the 10 is spotted (6.8)
            return false;
        }
        const call = shotData.getCall();
        const calledMoneyBall = !call?.ball || numberOf(call.ball) === this.options.moneyBall;
        if (!calledMoneyBall || !this.calledShotMade(shot, shotData)) {
            return false;
        }
        return this.options.earlyMoneyBallWins || shot.before.length === 1;
    }

    /**
     * The called ball went into the called pocket; without a call the shot is taken as called (an obvious shot,
     * WPA 1.7).
     */
    private calledShotMade(shot: ShotSummary, shotData: Shot<B>): boolean {
        const call = shotData.getCall();
        if (!call?.ball) {
            return true;
        }
        const pocketOk = call.pocket === undefined || shotData.getLog().getPocketOf(call.ball) === call.pocket;
        return shot.potted.includes(numberOf(call.ball)) && pocketOk;
    }
}
