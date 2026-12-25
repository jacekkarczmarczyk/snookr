import type { Ball, Position } from '../ball';
import { BallSet } from '../BallSet';
import { hasDirectPath } from '../geometry';
import type { BoardNote, Foul, RulesMessage } from '../messages';
import type { CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotJudgment, ShotOutcome, Ruleset } from '../Ruleset';
import type { Shot } from '../Shot';
import { choice, isCueBallPotted, pottedObjectBalls, rerack, withValue } from './common';
import { groupOf, numberOf, objectNumbers, otherGroup } from './pool';
import type { PoolEnvironment, PoolGroup } from './pool';

/**
 * What differs between the 8-ball rules. Sources: WPA Rules of Play (2026) section 4 and the general rules,
 * WEPF/IEPF International Eightball Rules Rev 2c, Old EPA Rules (1991) for English pool, section 8 of the WPA Rules of Play
 * (2026-10-21) for Blackball, IHPA Heyball Rules of Play (Rev. 2024) for Chinese 8-ball.
 */
export interface EightBallOptions {
    /** Rules of the break: WPA 4.3, WEPF 4f-4j, Old EPA 4, Blackball 8.5, IHPA 6 */
    break: 'wpa' | 'wepf' | 'english' | 'blackball' | 'heyball';
    /** Heyball: the crossings of the head string and pots a legal break needs (IHPA 6(c): 4); none: the rule is not played */
    breakCrossings?: number;
    /** Where the cue ball is placed for the break: kitchen (WPA 4.3(a)), baulk (WEPF 4e, Old EPA 4, Blackball 8.5(a)) or on the
     * head string near the side cushions (IHPA 6(a)) */
    breakZone: CueBallZone;
    /** Without a pot some ball must reach a cushion after the contact (WPA 3.3, WEPF 6p); not in Old EPA */
    railAfterContact: boolean;
    /** A snookered player needs no rail after the contact (Blackball 8.10) */
    noRailWhenSnookered?: boolean;
    /** Playing into a touching ball is a foul (WEPF 6o(1), Blackball 8.9); legal in WPA 3.7 and, when the ball is on, in
     * Old EPA 8 (then a ball not on is the wrong ball first) */
    pushIntoTouchingIsFoul: boolean;
    /** Playing away from a touching ball on counts as hitting it first (WEPF 6o(4), Old EPA 8, Blackball 8.9); not in WPA 3.7 */
    playingAwayIsHit: boolean;
    /** Potting a ball of the opponent: a foul except on the free shot (Old EPA 5), a foul without an own ball, also on
     * the free shot (Blackball 8.13(a)), or it only does not count for going on (WPA 4.5, WEPF 6d) */
    opponentBallPotted: 'foul' | 'foulAlone' | 'loseTurn';
    /** Balls of both groups potted on an open table: the called ball (WPA 4.4), the group hit first (WEPF 6a(4)),
     * the player chooses (Old EPA 4(E)), the table stays open (Blackball 8.6) */
    groupsWhenBothPotted: 'called' | 'firstHit' | 'choose' | 'open';
    /** Only a ball of the group hit first decides the groups (IHPA 12.1); elsewhere any legal pot */
    groupOfFirstHitOnly: boolean;
    /** After a foul: one visit with the cue ball in hand (WPA 4.9, WEPF 6e), two visits, the first shot free
     * (Old EPA 6), or one visit with the first shot free, which does not decide the groups (Blackball 8.13, 8.6) */
    foulPenalty: 'ballInHand' | 'twoVisits' | 'freeShot';
    /** The cue ball in hand after a foul: anywhere (WPA 4.9, WEPF 6e) or in baulk (Old EPA 6(B), Blackball 8.1) */
    inHandZone: CueBallZone;
    /** The ball and the pocket are called (WPA 4.6) */
    callShot: boolean;
    /** Potting the 8 together with another ball loses (Old EPA 7) */
    eightWithOtherBallLoses: boolean;
    /** The 8 may go in with the last ball of the group (Blackball 8.14(b)); elsewhere it needs a shot of its own */
    eightWithLastBallWins?: boolean;
}

/** WPA Rules of Play, section 4 (8-Ball) */
export const WPA_EIGHT_BALL: EightBallOptions = {
    break: 'wpa',
    breakZone: 'kitchen',
    railAfterContact: true,
    pushIntoTouchingIsFoul: false,
    playingAwayIsHit: false,
    opponentBallPotted: 'loseTurn',
    groupsWhenBothPotted: 'called',
    groupOfFirstHitOnly: false,
    foulPenalty: 'ballInHand',
    inHandZone: 'anywhere',
    callShot: true,
    eightWithOtherBallLoses: false,
};

/** WEPF/IEPF International Eightball Rules Rev 2c */
export const WEPF_EIGHT_BALL: EightBallOptions = {
    break: 'wepf',
    breakZone: 'baulk',
    railAfterContact: true,
    pushIntoTouchingIsFoul: true,
    playingAwayIsHit: true,
    opponentBallPotted: 'loseTurn',
    groupsWhenBothPotted: 'firstHit',
    groupOfFirstHitOnly: false,
    foulPenalty: 'ballInHand',
    inHandZone: 'anywhere',
    callShot: false,
    eightWithOtherBallLoses: false,
};

/** Old EPA Rules (1991): English pool with two visits */
export const ENGLISH_EIGHT_BALL: EightBallOptions = {
    break: 'english',
    breakZone: 'baulk',
    railAfterContact: false,
    pushIntoTouchingIsFoul: false,
    playingAwayIsHit: true,
    opponentBallPotted: 'foul',
    groupsWhenBothPotted: 'choose',
    groupOfFirstHitOnly: false,
    foulPenalty: 'twoVisits',
    inHandZone: 'baulk',
    callShot: false,
    eightWithOtherBallLoses: true,
};

/**
 * WPA Rules of Play, section 8 (Blackball). Not here: a stalemate (8.12), and the loss of the rack for a wrong ball hit on
 * purpose or no attempt to hit a ball on (8.14(c), (d)), as the game cannot tell the intention
 */
export const BLACKBALL: EightBallOptions = {
    break: 'blackball',
    breakZone: 'baulk',
    railAfterContact: true,
    noRailWhenSnookered: true,
    pushIntoTouchingIsFoul: true,
    playingAwayIsHit: true,
    opponentBallPotted: 'foulAlone',
    groupsWhenBothPotted: 'open',
    groupOfFirstHitOnly: false,
    foulPenalty: 'freeShot',
    inHandZone: 'baulk',
    callShot: false,
    eightWithOtherBallLoses: false,
    eightWithLastBallWins: true,
};

/** IHPA Heyball Rules of Play (Rev. 2024): Chinese 8-ball */
export const IHPA_HEYBALL: EightBallOptions = {
    break: 'heyball',
    breakCrossings: 4,
    breakZone: 'breakEnds',
    railAfterContact: true,
    pushIntoTouchingIsFoul: false,
    playingAwayIsHit: false,
    opponentBallPotted: 'loseTurn',
    groupsWhenBothPotted: 'firstHit',
    groupOfFirstHitOnly: true,
    foulPenalty: 'ballInHand',
    inHandZone: 'anywhere',
    callShot: false,
    eightWithOtherBallLoses: false,
};

/**
 * Heyball without the four crossings of 6(c): with the physics of the game at most one of nine strongest breaks passes them
 * (SNKR-129, SNKR-134), and three illegal ones lose the rack; four balls to the rails or pocketed are enough
 */
export const EASY_BREAK_HEYBALL: EightBallOptions = { ...IHPA_HEYBALL, breakCrossings: undefined };

/** IHPA 6, rule (a): so many illegal breaks in a rack lose it */
const HEYBALL_ILLEGAL_BREAKS = 3;
/** Blackball 8.5(b): without a pot so many balls cross the centre line on the break */
const BLACKBALL_CROSSINGS = 2;

export interface EightBallState extends FrameState {
    readonly player: number;
    /** Who broke the rack */
    readonly breaker: number;
    readonly isBreak: boolean;
    /** Groups of the players; null: the table is open */
    readonly groups: Readonly<Record<number, PoolGroup>> | null;
    /** The player has potted their whole group and plays the 8 */
    readonly cleared: readonly [boolean, boolean];
    /** The cue ball is in hand, in the zone */
    readonly inHand: CueBallZone | null;
    /** Visits left for the player at the table, the current one included (two after a foul in English pool) */
    readonly visits: number;
    /** The first shot of the first visit after a foul: any ball may be hit first (Old EPA 6(C), Blackball 8.1) */
    readonly freeShot: boolean;
    /** Heyball: illegal breaks of each player in this rack, also over the racks broken again (IHPA 6, rule (a)) */
    readonly illegalBreaks: readonly [number, number];
}

interface ShotSummary {
    cueBallPotted: boolean;
    potted: number[];
    firstNumber: number | null;
    eightPotted: boolean;
}

/**
 * Rules of 8-ball: groups, the 8 last; the variants differ by the options.
 */
export class EightBallRuleset<B extends Ball = Ball> implements Ruleset<EightBallState, B> {
    constructor(private readonly options: EightBallOptions, private readonly env: PoolEnvironment) {
    }

    /**
     * The shot clock ran out: a standard foul (WEPF 6j, WPA 3.14); the cue ball has not moved.
     */
    timeFoul(state: EightBallState): ShotOutcome<EightBallState, B> {
        return this.foulChoices(state, { kind: 'time' }, false);
    }

    startFrame(breaker: number): EightBallState {
        return breakState(breaker, this.options.breakZone);
    }

    evaluate(state: EightBallState, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        const shot = this.readShot(state, shotData, context);
        const result = state.isBreak ? this.afterBreak(state, shot, shotData, context) : this.afterShot(state, shot, shotData, context);
        // who plays the 8 now; a re-rack starts from scratch
        return {
            ...result,
            choices: result.choices.map(next => next.rerack ? next : { ...next, state: { ...next.state, cleared: this.cleared(next.state, context) } }),
        };
    }

    judge(state: EightBallState, shotData: Shot<B>): ShotJudgment {
        const first = this.firstHit(state, shotData);
        const potted = shotData.getBallsPotted().map(numberOf);
        if (potted.includes(0) || (first && !state.isBreak && !this.isBallOn(state, first))) {
            return 'foul';
        }
        const own = state.groups?.[state.player];
        return potted.some(ballNumber => ballNumber !== 0 && (!own || groupOf(ballNumber) === own || state.cleared[state.player])) ? 'scoring' : 'neutral';
    }

    isBallOn(state: EightBallState, ball: Ball): boolean {
        const ballNumber = numberOf(ball);
        if (ballNumber === 0) {
            return false;
        }
        if (state.freeShot) {
            return true;
        }
        if (!state.groups) {
            return ballNumber !== 8;
        }
        if (state.cleared[state.player]) {
            return ballNumber === 8;
        }
        return groupOf(ballNumber) === state.groups[state.player];
    }

    cueBallZone(state: EightBallState): CueBallZone {
        return state.inHand ?? 'anywhere';
    }

    /**
     * WPA 4.6: the ball and the pocket, or "safety"; the break is not called.
     */
    callOptions(state: EightBallState): CallOptions | null {
        return this.options.callShot && !state.isBreak ? { pocket: true, safety: true } : null;
    }

    getNotes(state: EightBallState, context: RulesContext<B>, phase: NotesPhase): [BoardNote[], BoardNote[]] {
        const notes: [BoardNote[], BoardNote[]] = [[], []];
        const { groups } = state;
        if (groups) {
            [0, 1].forEach(player => notes[player].push(state.cleared[player] ? { kind: 'onTheEight' } : { kind: 'group', group: groups[player] }));
        }
        const current = notes[state.player];
        if (!state.groups && !state.isBreak) {
            current.push({ kind: 'openTable' });
        }
        if (state.isBreak) {
            current.push({ kind: 'break' });
        }
        if (state.visits > 1) {
            current.push({ kind: 'visits', count: state.visits });
        }
        if (state.freeShot && phase !== 'rolling') {
            current.push({ kind: 'freeShot' });
        }
        // Blackball 8.1: the referee declares the snooker, here the game
        if (this.options.noRailWhenSnookered && !state.isBreak && phase === 'aiming' && this.isSnookered(state, context, ball => ball.isPotted() ? null : ball.getPosition())) {
            current.push({ kind: 'snookered' });
        }
        return notes;
    }

    /**
     * The ball hit first; playing away from a touching ball on is a hit of it, whatever the cue ball hits later (WEPF 6o(4),
     * Old EPA 8, Blackball 8.9).
     */
    private firstHit(state: EightBallState, shotData: Shot<B>): B | null {
        return this.playedAwayFrom(state, shotData) ?? shotData.getFirstTouched();
    }

    private playedAwayFrom(state: EightBallState, shotData: Shot<B>): B | null {
        return this.options.playingAwayIsHit && !shotData.getPushedBall() ? shotData.getTouchingBalls().find(ball => this.isBallOn(state, ball)) ?? null : null;
    }

    /**
     * Blackball 8.1: the cue ball has no straight way to any part of a ball on.
     *
     * @param placeOf where the ball was, null: not on the table
     */
    private isSnookered(state: EightBallState, context: RulesContext<B>, placeOf: (ball: B) => Position | null): boolean {
        const placed = (balls: B[]) => balls.flatMap(ball => {
            const place = placeOf(ball);
            return place ? [{ position: place, radius: ball.getBallRadius() }] : [];
        });
        const objectBalls = context.balls.filter(ball => ball !== context.cueBall);
        const [cueBall] = placed([context.cueBall]);
        const ballsOn = placed(objectBalls.filter(ball => this.isBallOn(state, ball)));
        return !!cueBall && ballsOn.length > 0 && !hasDirectPath(cueBall, ballsOn, placed(objectBalls.filter(ball => !this.isBallOn(state, ball))));
    }

    private readShot(state: EightBallState, shotData: Shot<B>, context: RulesContext<B>): ShotSummary {
        const potted = pottedObjectBalls(shotData, context.cueBall).map(numberOf);
        const first = this.firstHit(state, shotData);
        return {
            cueBallPotted: isCueBallPotted(shotData, context.cueBall),
            potted,
            firstNumber: first ? numberOf(first) : null,
            eightPotted: potted.includes(8),
        };
    }

    private eightBall(context: RulesContext<B>): B[] {
        return context.balls.filter(ball => numberOf(ball) === 8);
    }

    // ---------------------------------------------------------------- the break

    private afterBreak(state: EightBallState, shot: ShotSummary, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        switch (this.options.break) {
            case 'wpa':
                return this.afterWpaBreak(state, shot, shotData, context);
            case 'heyball':
                return this.illegalHeyballBreak(state, shot, shotData, context) ?? this.afterLegalBreak(state, shot, context);
            case 'wepf':
                return this.afterWepfBreak(state, shot, context);
            case 'english':
                return this.afterEnglishBreak(state, shot, shotData);
            case 'blackball':
                return this.afterBlackballBreak(state, shot, shotData, context);
        }
    }

    /**
     * WPA 4.3: a pot or four object balls to the rails (a pocketed ball counts as driven to a rail, WPA 2.7).
     */
    private afterWpaBreak(state: EightBallState, shot: ShotSummary, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        const breaker = state.player;
        const incoming = 1 - breaker;
        const toRails = new Set([...shotData.getLog().getObjectBallsToCushion(), ...shotData.getBallsPotted().filter(ball => ball !== context.cueBall)]).size;
        const kitchen = 'kitchen';

        if (!shot.potted.length && toRails < 4) {
            // WPA 4.3(d): the incoming player accepts the table, re-racks and breaks, or has the breaker re-break
            const inHand = shot.cueBallPotted ? kitchen : null;
            return outcome([
                choice(playState(state, incoming, inHand), { kind: 'turn', player: incoming, how: 'fromPosition', inHand: inHand ?? undefined }),
                rerack(breakState(incoming, this.options.breakZone)),
                rerack(breakState(breaker, this.options.breakZone)),
            ], { kind: 'illegalBreak', decides: incoming, shortfall: { unit: 'rails', reached: toRails, required: 4 } });
        }

        return this.afterLegalBreak(state, shot, context);
    }

    /**
     * IHPA 6: fewer than four object balls to the rails is a soft break (rules (b), (d)); fewer than four crossings of the
     * head string an illegal one (c). Null: the break is legal.
     */
    private illegalHeyballBreak(state: EightBallState, shot: ShotSummary, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<EightBallState, B> | null {
        const breaker = state.player;
        const incoming = 1 - breaker;
        const log = shotData.getLog();
        const respot = shot.eightPotted ? this.eightBall(context) : [];
        // IHPA 8: after a foul of the breaker the cue ball in hand behind the head string
        const inHand = shot.cueBallPotted ? 'kitchen' : null;
        const accept: ShotChoice<EightBallState, B> = choice(playState(state, incoming, inHand), {
            kind: 'turn', player: incoming, how: 'fromPosition', inHand: inHand ?? undefined, eightSpotted: shot.eightPotted || undefined,
        });

        const toRails = new Set([...log.getObjectBallsToCushion(), ...shotData.getBallsPotted().filter(ball => ball !== context.cueBall)]).size;
        if (toRails < 4) {
            // rule (d): the incoming player accepts the table, or breaks a new rack or has it broken. The loss of the rack
            // for a deliberate one (rule (b)) is for a referee: the game cannot tell the intention
            return outcome([
                accept,
                rerack({ ...breakState(incoming, this.options.breakZone), illegalBreaks: state.illegalBreaks }),
                rerack({ ...breakState(breaker, this.options.breakZone), illegalBreaks: state.illegalBreaks }),
            ], { kind: 'illegalBreak', decides: incoming, shortfall: { unit: 'softBreak', reached: toRails, required: 4 } }, respot);
        }

        const required = this.options.breakCrossings;
        if (!required) {
            return null;
        }
        // (c)(1)-(5): the centre of the ball over the head string; a ball that crossed it and was potted counts twice
        const crossings = shot.potted.length + context.balls.filter(ball => ball !== context.cueBall && this.crossed(this.env.table.headString, ball, shotData)).length;
        if (crossings >= required) {
            return null;
        }
        const illegalBreaks = withValue(state.illegalBreaks, breaker, state.illegalBreaks[breaker] + 1);
        if (illegalBreaks[breaker] >= HEYBALL_ILLEGAL_BREAKS) {
            return { ...single<B>({ ...state, illegalBreaks }), winner: incoming };
        }
        // the options (1) and (2): the table as it is or a new rack, for the incoming player or for the breaker
        const again: ShotChoice<EightBallState, B>[] = shot.cueBallPotted
            ? []
            : [choice(playState({ ...state, illegalBreaks }, breaker, null), { kind: 'turn', player: breaker, how: 'again', eightSpotted: shot.eightPotted || undefined })];
        return outcome([
            { ...accept, state: { ...accept.state, illegalBreaks } },
            ...again,
            rerack({ ...breakState(incoming, this.options.breakZone), illegalBreaks }),
            rerack({ ...breakState(breaker, this.options.breakZone), illegalBreaks }),
        ], { kind: 'illegalBreak', decides: incoming, shortfall: { unit: 'crossings', reached: crossings, required } }, respot);
    }

    /** The ball was over the line across the table at some time of the shot, given by its distance from the head cushion */
    private crossed(line: number, ball: B, shotData: Shot<B>): boolean {
        const { table } = this.env;
        const reach = shotData.getLog().getReach(ball);
        return !!reach && [reach.minY, reach.maxY].some(y => table.along({ getX: () => reach.minX, getY: () => y }) <= line);
    }

    /**
     * After a legal break: WPA 4.3(c), (e), (f), (h); the same in heyball (IHPA 6, rules (d), (e), 8, 10).
     */
    private afterLegalBreak(state: EightBallState, shot: ShotSummary, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        const breaker = state.player;
        const incoming = 1 - breaker;
        const kitchen = 'kitchen';

        if (shot.eightPotted && shot.cueBallPotted) {
            // WPA 4.3(f): the 8 and the cue ball - the incoming player has the 8 spotted and the cue ball behind
            // the head string, or re-breaks
            return outcome([
                choice(playState(state, incoming, kitchen), { kind: 'turn', player: incoming, how: 'plays', eightSpotted: true, inHand: kitchen }),
                rerack(breakState(incoming, this.options.breakZone)),
            ], { kind: 'eightOnBreak', decides: incoming, withCueBall: true }, this.eightBall(context));
        }

        if (shot.eightPotted) {
            // WPA 4.3(e): the breaker has the 8 spotted and continues, or re-breaks
            return outcome([
                choice(playState(state, breaker, null), { kind: 'turn', player: breaker, how: 'continues', eightSpotted: true }),
                rerack(breakState(breaker, this.options.breakZone)),
            ], { kind: 'eightOnBreak', decides: breaker, withCueBall: false }, this.eightBall(context));
        }

        if (shot.cueBallPotted) {
            // WPA 4.3(h): a foul on the break, the cue ball in hand behind the head string
            return foulOutcome({ kind: 'cueBallPotted', onBreak: true }, breaker, [incomingTurn(state, kitchen)]);
        }

        // WPA 4.3(c): a pot on a legal break continues, the table stays open
        return single(playState(state, shot.potted.length ? breaker : incoming, null));
    }

    /**
     * WEPF 4f-4j: three points - one for a potted object ball, one for an object ball over the centre line.
     */
    private afterWepfBreak(state: EightBallState, shot: ShotSummary, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        const breaker = state.player;
        const incoming = 1 - breaker;
        const { table } = this.env;
        const overCentre = context.balls.filter(ball => ball !== context.cueBall && !ball.isPotted()
            && table.along(ball.getPosition()) - ball.getBallRadius() > table.length / 2).length;
        const points = shot.potted.length + overCentre;

        if (points < 3) {
            // WEPF 4g: re-rack; the opponent breaks or gives the break back
            return outcome([
                rerack(breakState(incoming, this.options.breakZone)),
                rerack(breakState(breaker, this.options.breakZone)),
            ], { kind: 'illegalBreak', decides: incoming, shortfall: { unit: 'points', reached: points, required: 3 } });
        }

        // WEPF 4i: the 8 is always re-spotted
        const respot = shot.eightPotted ? this.eightBall(context) : [];
        if (shot.cueBallPotted) {
            // WEPF 4j(1): in-off on a legal break - loss of turn, the cue ball in hand in baulk
            return { ...foulOutcome({ kind: 'cueBallPotted', onBreak: true }, breaker, [incomingTurn(state, 'baulk')]), ballsToRespot: respot };
        }
        // WEPF 4i: the 8 as the only ball potted - the turn passes; other balls potted - the breaker continues
        const continues = shot.potted.some(ballNumber => ballNumber !== 8);
        return { ...single(playState(state, continues ? breaker : incoming, null)), ballsToRespot: respot };
    }

    /**
     * Old EPA 4: a pot or two object balls to a cushion; the 8 on the break re-racks.
     */
    private afterEnglishBreak(state: EightBallState, shot: ShotSummary, shotData: Shot<B>): ShotOutcome<EightBallState, B> {
        const breaker = state.player;
        const incoming = 1 - breaker;

        if (shot.eightPotted) {
            // Old EPA 4(D): re-rack, the same player breaks, no penalty
            return outcome([rerack(breakState(breaker, this.options.breakZone))], { kind: 'eightOnBreakRerack', breaker });
        }

        const toCushion = shotData.getLog().getObjectBallsToCushion().length;
        if (!shot.potted.length && toCushion < 2) {
            // Old EPA 4: a foul break - re-rack, the opponent breaks with two visits
            return outcome([rerack({ ...breakState(incoming, this.options.breakZone), visits: 2 })], {
                kind: 'breakFoulRerack',
                breaker: incoming,
                shortfall: { unit: 'rails', reached: toCushion, required: 2 },
            });
        }

        if (shot.cueBallPotted) {
            // Old EPA 5, 6: in-off - two visits for the opponent; balls potted on a foul do not decide the groups (4(G))
            return this.foulChoices(state, { kind: 'cueBallPotted' }, true);
        }

        if (!shot.potted.length) {
            return single(playState(state, incoming, null));
        }
        // Old EPA 4(E): the first legal pot decides the groups
        return this.withGroups(state, shot, groups => single(playState({ ...state, groups }, breaker, null)));
    }

    /**
     * Blackball 8.5: a pot or two object balls over the centre line, else a foul (no new rack); the black on the break re-racks.
     */
    private afterBlackballBreak(state: EightBallState, shot: ShotSummary, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        const breaker = state.player;
        if (shot.eightPotted) {
            // 8.5(c): the same player breaks again, also after a scratch
            return outcome([rerack(breakState(breaker, this.options.breakZone))], { kind: 'eightOnBreakRerack', breaker });
        }
        if (shot.cueBallPotted) {
            return this.foulChoices(state, { kind: 'cueBallPotted', onBreak: true }, true);
        }
        const crossings = context.balls.filter(ball => ball !== context.cueBall && this.crossed(this.env.table.length / 2, ball, shotData)).length;
        if (!shot.potted.length && crossings < BLACKBALL_CROSSINGS) {
            return this.foulChoices(state, { kind: 'breakCrossings', reached: crossings, required: BLACKBALL_CROSSINGS }, false);
        }
        // 8.6, 8.7: a pot continues, the table is open after the break
        return single(playState(state, shot.potted.length ? breaker : 1 - breaker, null));
    }

    // ---------------------------------------------------------------- shots after the break

    private afterShot(state: EightBallState, shot: ShotSummary, shotData: Shot<B>, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        const player = state.player;
        const foul = this.findFoul(state, shot, shotData, context);

        if (shot.eightPotted) {
            return this.eightPotted(state, shot, shotData, foul, context);
        }
        if (foul) {
            return this.foulChoices(state, foul, shot.cueBallPotted);
        }

        const call = shotData.getCall();
        if (!state.groups) {
            // the first legal pot decides the groups (WPA 4.4 the called ball, WEPF 6a, Old EPA 4(E), IHPA 12.1)
            const firstGroup = groupOf(shot.firstNumber ?? 0);
            const deciding = this.options.groupOfFirstHitOnly ? shot.potted.filter(ballNumber => groupOf(ballNumber) === firstGroup) : shot.potted;
            const assigning = this.options.callShot && call ? this.continues(state, shot, shotData) : deciding.length > 0;
            if (!assigning) {
                return this.endOfVisit(state);
            }
            if (this.options.foulPenalty === 'freeShot' && state.freeShot) {
                // Blackball 8.6: the free shot does not decide the groups
                return single(playState(state, player, null));
            }
            return this.withGroups(state, shot, groups => single(playState({ ...state, groups }, player, null)), shotData);
        }

        if (this.continues(state, shot, shotData)) {
            return single(playState(state, player, null));
        }
        return this.endOfVisit(state);
    }

    /**
     * The foul of the shot, or null: no ball hit, a wrong ball first, the cue ball potted, playing into a touching
     * ball, no rail after contact, a ball of the opponent potted.
     */
    private findFoul(state: EightBallState, shot: ShotSummary, shotData: Shot<B>, context: RulesContext<B>): Foul | null {
        const first = this.firstHit(state, shotData);
        if (!first) {
            return { kind: 'noBallHit' };
        }
        if (!this.isBallOn(state, first)) {
            return { kind: 'wrongBallFirst', hit: first };
        }
        if (shot.cueBallPotted) {
            return { kind: 'cueBallPotted' };
        }
        const pushed = shotData.getPushedBall();
        if (this.options.pushIntoTouchingIsFoul && pushed) {
            return { kind: 'pushedTouching', ball: pushed };
        }
        const eightOn = state.cleared[state.player];
        const legalPot = shot.potted.some(ballNumber => ballNumber !== 8 || eightOn);
        if (this.options.railAfterContact && !legalPot && !this.isRailAfterHit(state, shotData)
            && !(this.options.noRailWhenSnookered && this.isSnookered(state, context, ball => shotData.getLog().getStart(ball)))) {
            return { kind: 'noRailAfterContact' };
        }
        return this.isOpponentBallFoul(state, shot) ? { kind: 'opponentBallPotted' } : null;
    }

    private isRailAfterHit(state: EightBallState, shotData: Shot<B>): boolean {
        const log = shotData.getLog();
        // the touching ball was hit when the shot began
        return this.playedAwayFrom(state, shotData) ? log.getEvents().some(event => event.type === 'cushion') : log.isRailAfterContact();
    }

    private isOpponentBallFoul(state: EightBallState, shot: ShotSummary): boolean {
        const own = state.groups?.[state.player];
        if (!own || !shot.potted.some(ballNumber => groupOf(ballNumber) === otherGroup(own))) {
            return false;
        }
        switch (this.options.opponentBallPotted) {
            case 'foul':
                return !state.freeShot;
            case 'foulAlone':
                return !shot.potted.some(ballNumber => groupOf(ballNumber) === own);
            case 'loseTurn':
                return false;
        }
    }

    /**
     * The 8 potted after the break: the frame is won or lost (WPA 4.8, WEPF 6f, Old EPA 7, Blackball 8.14(a), (b)).
     */
    private eightPotted(state: EightBallState, shot: ShotSummary, shotData: Shot<B>, foul: Foul | null, context: RulesContext<B>): ShotOutcome<EightBallState, B> {
        const player = state.player;
        const lost = (): ShotOutcome<EightBallState, B> => ({ ...single(state), winner: 1 - player });
        const onEight = state.cleared[player] || (!!this.options.eightWithLastBallWins && this.cleared(state, context)[player]);
        if (foul || !onEight) {
            return lost();
        }
        const call = shotData.getCall();
        const eight = this.eightBall(context)[0];
        // WPA 1.7, 4.8(c): a safety is called instead of a pocket, so the 8 falls in an uncalled one
        if (this.options.callShot && call?.safety) {
            return lost();
        }
        if (this.options.callShot && call?.pocket !== undefined && eight && shotData.getLog().getPocketOf(eight) !== call.pocket) {
            return lost();
        }
        const others = shot.potted.filter(ballNumber => ballNumber !== 8);
        const own = state.groups?.[player];
        if (this.options.eightWithOtherBallLoses && others.length && !(state.freeShot && others.every(ballNumber => groupOf(ballNumber) !== own))) {
            return lost();
        }
        return { ...single(state), winner: player };
    }

    /**
     * The player goes on after a legal shot: the called ball potted (WPA 4.5), a ball of the own group potted
     * (WEPF 6b, Old EPA 4, Blackball 8.7), any ball potted on the free shot (Old EPA 6(C)).
     */
    private continues(state: EightBallState, shot: ShotSummary, shotData: Shot<B>): boolean {
        const call = shotData.getCall();
        if (this.options.callShot && call) {
            if (call.safety || !call.ball) {
                return false;
            }
            const called = numberOf(call.ball);
            const pocketOk = call.pocket === undefined || shotData.getLog().getPocketOf(call.ball) === call.pocket;
            return shot.potted.includes(called) && pocketOk;
        }
        if (state.freeShot) {
            return shot.potted.length > 0;
        }
        const own = state.groups?.[state.player];
        return shot.potted.some(ballNumber => groupOf(ballNumber) === own);
    }

    /**
     * The groups after a legal pot on an open table; with balls of both groups the options decide (WPA 4.4 the
     * called ball, WEPF 6a(4) the group hit first, Old EPA 4(E) the player chooses, Blackball 8.6 not decided yet).
     */
    private withGroups(state: EightBallState, shot: ShotSummary, next: (groups: Record<number, PoolGroup>) => ShotOutcome<EightBallState, B>, shotData?: Shot<B>): ShotOutcome<EightBallState, B> {
        const player = state.player;
        const pottedGroups = [...new Set(shot.potted.map(groupOf).filter((group): group is PoolGroup => group !== null))];
        const assign = (group: PoolGroup): Record<number, PoolGroup> => ({ [player]: group, [1 - player]: otherGroup(group) });
        if (pottedGroups.length === 1) {
            return next(assign(pottedGroups[0]));
        }
        switch (this.options.groupsWhenBothPotted) {
            case 'firstHit':
                return next(assign(groupOf(shot.firstNumber ?? 0) ?? pottedGroups[0]));
            case 'called': {
                const called = shotData?.getCall()?.ball;
                return next(assign(groupOf(called ? numberOf(called) : shot.potted[0]) ?? pottedGroups[0]));
            }
            case 'open':
                return single(playState(state, player, null));
            case 'choose':
                return outcome(
                    pottedGroups.map(group => choice(playState({ ...state, groups: assign(group) }, player, null), { kind: 'group', player, group })),
                    { kind: 'chooseGroup', player },
                );
        }
    }

    /**
     * No pot, no foul: the second visit (Old EPA 6) or the other player.
     */
    private endOfVisit(state: EightBallState): ShotOutcome<EightBallState, B> {
        if (state.visits > 1) {
            return single({ ...state, isBreak: false, inHand: null, visits: state.visits - 1, freeShot: false });
        }
        return single(playState(state, 1 - state.player, null));
    }

    /**
     * After a foul the other player: the cue ball in hand (WPA 4.9, WEPF 6e), or a free shot with the cue ball where it lies
     * or in baulk, in two visits (Old EPA 6) or in one (Blackball 8.1, 8.13).
     */
    private foulChoices(state: EightBallState, foul: Foul, cueBallPotted: boolean): ShotOutcome<EightBallState, B> {
        const incoming = 1 - state.player;
        const zone = this.options.inHandZone;
        if (this.options.foulPenalty === 'ballInHand') {
            return foulOutcome(foul, state.player, [incomingTurn(state, zone)]);
        }
        const visits = this.options.foulPenalty === 'twoVisits' ? 2 : 1;
        const freeShot = (inHand: CueBallZone | null): EightBallState => ({ ...playState(state, incoming, inHand), visits, freeShot: true });
        const inHand = choice(freeShot(zone), { kind: 'turn', player: incoming, how: 'plays', visits, inHand: zone });
        const fromPosition = choice(freeShot(null), { kind: 'turn', player: incoming, how: 'fromPosition', visits });
        return foulOutcome(foul, state.player, cueBallPotted ? [inHand] : [fromPosition, inHand]);
    }

    /**
     * Who has potted their whole group, after the shot.
     */
    private cleared(state: EightBallState, context: RulesContext<B>): [boolean, boolean] {
        const groups = state.groups;
        if (!groups) {
            return [false, false];
        }
        const left = objectNumbers(new BallSet(context.balls).unpotted());
        return [0, 1].map(player => !left.some(ballNumber => groupOf(ballNumber) === groups[player])) as [boolean, boolean];
    }
}

function breakState(breaker: number, zone: CueBallZone): EightBallState {
    return { player: breaker, breaker, isBreak: true, groups: null, cleared: [false, false], inHand: zone, visits: 1, freeShot: false, illegalBreaks: [0, 0] };
}

/**
 * State of the next shot of the player: after the break, one visit.
 */
function playState(state: EightBallState, player: number, inHand: CueBallZone | null): EightBallState {
    const visits = player === state.player ? state.visits : 1;
    return { ...state, player, isBreak: false, inHand, visits, freeShot: false };
}

/**
 * The other player plays with the cue ball in hand.
 */
function incomingTurn<B extends Ball>(state: EightBallState, zone: CueBallZone): ShotChoice<EightBallState, B> {
    const incoming = 1 - state.player;
    return choice(playState(state, incoming, zone), { kind: 'turn', player: incoming, how: 'plays', inHand: zone });
}

function outcome<B extends Ball>(choices: ShotChoice<EightBallState, B>[], message: RulesMessage | null, ballsToRespot: readonly B[] = []): ShotOutcome<EightBallState, B> {
    return { points: [0, 0], ballsToRespot, winner: null, choices, message };
}

function single<B extends Ball>(state: EightBallState): ShotOutcome<EightBallState, B> {
    return outcome([choice(state)], null);
}

function foulOutcome<B extends Ball>(foul: Foul, offender: number, choices: ShotChoice<EightBallState, B>[]): ShotOutcome<EightBallState, B> {
    return outcome(choices, { kind: 'poolFoul', offender, foul, decides: choices.length > 1 ? 1 - offender : null });
}
