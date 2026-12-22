import type { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import type { BoardNote, CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotOutcome, SnookrRuleset } from './SnookrRuleset';
import type { SnookrShotData } from './SnookrShotData';
import { describeInHand, objectNumbers } from './snookrPool';
import type { PoolEnvironment } from './snookrPool';
import { TIME_FOUL } from './snookrTexts';

/**
 * What differs between the rotation games (lowest ball first). Source: WPA Rules of Play (2026), sections 5
 * (9-Ball) and 6 (10-Ball).
 */
export interface RotationOptions {
    /** The ball that wins the rack */
    moneyBall: number;
    /** Shots are called, without a safety call (WPA 6.5) */
    callShot: boolean;
    /** The money ball wins whenever it is legally pocketed (WPA 5.5); otherwise only as the last ball (WPA 6.7) */
    earlyMoneyBallWins: boolean;
}

/** WPA 5: 9-Ball */
export const WPA_NINE_BALL: RotationOptions = { moneyBall: 9, callShot: false, earlyMoneyBallWins: true };

/** WPA 6: 10-Ball (no early ten) */
export const WPA_TEN_BALL: RotationOptions = { moneyBall: 10, callShot: true, earlyMoneyBallWins: false };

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

interface Shot {
    cueBallPotted: boolean;
    potted: number[];
    first: SnookrBall | null;
    moneyBallPotted: boolean;
    /** Object balls on the table before the shot */
    before: number[];
}

/**
 * Rules of the rotation games: 9-ball and 10-ball.
 */
export class SnookrRotationRuleset implements SnookrRuleset<RotationState> {
    constructor(private readonly options: RotationOptions, private readonly env: PoolEnvironment) {
    }

    startFrame(breaker: number, balls: SnookrBallSet): RotationState {
        return {
            player: breaker,
            breaker,
            isBreak: true,
            ballOn: Math.min(...objectNumbers(balls.unpotted(), this.env.numberOf)),
            // WPA 5.3(a), 6.3(a): the cue ball in hand above the head string
            inHand: 'kitchen',
            pushOutAllowed: false,
            fouls: [0, 0],
        };
    }

    evaluate(state: RotationState, shotData: SnookrShotData, context: RulesContext): ShotOutcome<RotationState> {
        const shot = this.readShot(shotData, context);
        const foul = this.findFoul(state, shot, shotData);
        const pushOut = state.pushOutAllowed && !!shotData.getCall()?.pushOut;
        // WPA 5.6, 6.8: the money ball is spotted when pocketed on a foul or a push out, or not as the winning ball
        const respotMoneyBall = shot.moneyBallPotted && !this.wins(state, shot, shotData, foul, pushOut);
        const ballsToRespot = respotMoneyBall ? context.balls.filter(ball => this.env.numberOf(ball) === this.options.moneyBall) : new SnookrBallSet();
        const left = objectNumbers(context.balls.unpotted().add(ballsToRespot), this.env.numberOf);
        const ballOn = left.length ? Math.min(...left) : this.options.moneyBall;
        const next = (player: number, inHand: CueBallZone | null, fouls: readonly [number, number]): RotationState => ({
            ...state, player, isBreak: false, ballOn, inHand, pushOutAllowed: false, fouls,
        });
        const player = state.player;
        const incoming = 1 - player;
        const [playerName, incomingName] = [context.names[player], context.names[incoming]];
        const result = (choices: ShotChoice<RotationState>[], question: ShotOutcome<RotationState>['question'] = null): ShotOutcome<RotationState> =>
            ({ points: [0, 0], ballsToRespot, winner: null, choices, question });

        if (foul) {
            return this.afterFoul(state, foul, ballOn, ballsToRespot, context);
        }

        const fouls = withFouls(state.fouls, player, 0);
        if (this.wins(state, shot, shotData, foul, pushOut)) {
            return { ...result([choice('', next(player, null, fouls))]), winner: player };
        }

        if (pushOut) {
            // WPA 5.4, 6.4: after a push out without a foul the other player chooses who shoots
            return result([
                choice(`${incomingName} gra z tej pozycji`, next(incoming, null, fouls)),
                choice(`${playerName} gra ponownie`, next(player, null, fouls)),
            ], { title: `Push out · decyduje ${incomingName}`, description: '' });
        }

        if (state.isBreak) {
            // WPA 5.4, 6.4: a push out is possible on the next shot; a pot on the break continues
            const afterBreak = (nextPlayer: number): RotationState => ({ ...next(nextPlayer, null, fouls), pushOutAllowed: true });
            return result([choice('', afterBreak(shot.potted.length ? player : incoming))]);
        }

        if (!shot.potted.length) {
            // WPA 5.5: no pot - the incoming player plays from the position left
            return result([choice('', next(incoming, null, fouls))]);
        }
        if (this.options.callShot && !this.calledShotMade(shot, shotData)) {
            // WPA 6.6: a ball pocketed without making the called shot - the other player chooses who shoots
            return result([
                choice(`${incomingName} gra`, next(incoming, null, fouls)),
                choice(`${playerName} gra dalej`, next(player, null, fouls)),
            ], { title: `Bila wbita bez zapowiedzi · decyduje ${incomingName}`, description: '' });
        }
        // WPA 5.5, 6.7: a legal pot continues
        return result([choice('', next(player, null, fouls))]);
    }

    /**
     * The shot clock ran out: a standard foul (WPA 3.14).
     */
    timeFoul(state: RotationState, context: RulesContext): ShotOutcome<RotationState> {
        return this.afterFoul(state, TIME_FOUL, state.ballOn, new SnookrBallSet(), context);
    }

    /**
     * WPA 5.7, 6.9: the incoming player has the cue ball in hand anywhere; WPA 5.8, 6.10: three fouls in a row lose
     * the rack.
     */
    private afterFoul(state: RotationState, foul: string, ballOn: number, ballsToRespot: SnookrBallSet, context: RulesContext): ShotOutcome<RotationState> {
        const player = state.player;
        const incoming = 1 - player;
        const fouls = withFouls(state.fouls, player, state.fouls[player] + 1);
        const next = (inHand: CueBallZone | null): RotationState => ({ ...state, player: incoming, isBreak: false, ballOn, inHand, pushOutAllowed: false, fouls });
        if (fouls[player] >= 3) {
            return { points: [0, 0], ballsToRespot, winner: incoming, choices: [choice('', next(null))], question: null };
        }
        return {
            points: [0, 0],
            ballsToRespot,
            winner: null,
            choices: [choice('Graj', next('anywhere'))],
            question: {
                title: `Faul: ${foul}`,
                description: `${context.names[incoming]} gra, ${describeInHand('anywhere')}${fouls[player] === 2 ? `. ${context.names[player]} ma dwa faule z rzędu` : ''}`,
            },
        };
    }

    judge(state: RotationState, shotData: SnookrShotData): 'scoring' | 'foul' | 'neutral' {
        const potted = shotData.getBallsPotted().map(this.env.numberOf);
        const first = shotData.getFirstTouched();
        if (potted.includes(0) || (first && !this.isBallOn(state, first) && !shotData.getCall()?.pushOut)) {
            return 'foul';
        }
        return potted.length ? 'scoring' : 'neutral';
    }

    isBallOn(state: RotationState, ball: SnookrBall): boolean {
        return this.env.numberOf(ball) === state.ballOn;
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

    getNotes(state: RotationState, _context: RulesContext, phase: NotesPhase): [BoardNote[], BoardNote[]] {
        const notes: [BoardNote[], BoardNote[]] = [[], []];
        const current = notes[state.player];
        if (state.isBreak) {
            current.push({ text: 'Rozbicie' });
        } else {
            current.push({ text: 'Bila na:', value: state.ballOn });
        }
        if (state.pushOutAllowed && phase !== 'rolling') {
            current.push({ text: 'Można zagrać push out', tone: 'good' });
        }
        [0, 1].forEach(player => {
            if (state.fouls[player] === 2) {
                // WPA 3.13: the player on two fouls is warned
                notes[player].push({ text: 'Dwa faule z rzędu', tone: 'warning' });
            }
        });
        return notes;
    }

    private readShot(shotData: SnookrShotData, context: RulesContext): Shot {
        const { numberOf } = this.env;
        const pottedBalls = shotData.getBallsPotted().not(context.cueBall);
        const potted = pottedBalls.map(numberOf);
        return {
            cueBallPotted: !!shotData.getBallsPotted().filter(ball => ball === context.cueBall).count(),
            potted,
            first: shotData.getFirstTouched(),
            moneyBallPotted: potted.includes(this.options.moneyBall),
            before: objectNumbers(context.balls.unpotted().add(pottedBalls), numberOf),
        };
    }

    /**
     * The foul of the shot: the cue ball potted (WPA 3.1), not the lowest ball first (3.2), no rail after contact
     * without a pot (3.3), a break without a pot and four balls to the rails (5.3(b), 6.3(b)). On a push out 3.2
     * and 3.3 are suspended (5.4, 6.4).
     */
    private findFoul(state: RotationState, shot: Shot, shotData: SnookrShotData): string | null {
        if (shot.cueBallPotted) {
            return 'Biała w łuzie';
        }
        if (state.pushOutAllowed && shotData.getCall()?.pushOut) {
            return null;
        }
        if (!shot.first) {
            return 'Nie trafiono żadnej bili';
        }
        if (!this.isBallOn(state, shot.first)) {
            return `Pierwsza trafiona bila: ${this.env.numberOf(shot.first)}, a nie ${state.ballOn}`;
        }
        const log = shotData.getLog();
        if (state.isBreak) {
            const toRails = new Set([...log.getObjectBallsToCushion(), ...shotData.getBallsPotted().map(ball => ball)]).size;
            return shot.potted.length || toRails >= 4 ? null : `Do band doszło ${toRails} z 4 wymaganych bil`;
        }
        if (!shot.potted.length && !log.isRailAfterContact()) {
            return 'Po trafieniu żadna bila nie dotknęła bandy';
        }
        return null;
    }

    /**
     * The money ball legally pocketed: at any time (WPA 5.5), or on a called shot as the last ball (WPA 6.7).
     */
    private wins(state: RotationState, shot: Shot, shotData: SnookrShotData, foul: string | null, pushOut: boolean): boolean {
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
        const calledMoneyBall = !call?.ball || this.env.numberOf(call.ball) === this.options.moneyBall;
        if (!calledMoneyBall || !this.calledShotMade(shot, shotData)) {
            return false;
        }
        return this.options.earlyMoneyBallWins || shot.before.length === 1;
    }

    /**
     * The called ball went into the called pocket; without a call the shot is taken as called (an obvious shot,
     * WPA 1.7).
     */
    private calledShotMade(shot: Shot, shotData: SnookrShotData): boolean {
        const call = shotData.getCall();
        if (!call?.ball) {
            return true;
        }
        const pocketOk = call.pocket === undefined || shotData.getLog().getPocketOf(call.ball) === call.pocket;
        return shot.potted.includes(this.env.numberOf(call.ball)) && pocketOk;
    }
}

function withFouls(fouls: readonly [number, number], player: number, count: number): [number, number] {
    const result: [number, number] = [fouls[0], fouls[1]];
    result[player] = count;
    return result;
}

function choice(label: string, state: RotationState): ShotChoice<RotationState> {
    return { label, state, cueBallInHand: state.inHand !== null };
}
