import type { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import type { BoardNote, CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotClock, ShotOutcome, SnookrRuleset } from './SnookrRuleset';
import type { SnookrShotData } from './SnookrShotData';
import { describeInHand, groupOf, objectNumbers, otherGroup } from './snookrPool';
import type { PoolEnvironment, PoolGroup } from './snookrPool';

/**
 * What differs between the 8-ball rules. Sources: WPA Rules of Play (2026) section 4 and the general rules,
 * WEPF/IEPF International Eightball Rules Rev 2c, Old EPA Rules (1991) for English pool.
 */
export interface EightBallOptions {
    /** Rules of the break: WPA 4.3, WEPF 4f-4j, Old EPA 4 */
    break: 'wpa' | 'wepf' | 'english';
    /** Where the cue ball is placed for the break: kitchen (WPA 4.3(a)) or baulk (WEPF 4e, Old EPA 4) */
    breakZone: CueBallZone;
    /** Without a pot some ball must reach a cushion after the contact (WPA 3.3, WEPF 6p); not in Old EPA */
    railAfterContact: boolean;
    /** Playing into a touching ball is a foul (WEPF 6o, Old EPA 8(A)); legal in WPA 3.7 */
    pushIntoTouchingIsFoul: boolean;
    /** Potting a ball of the opponent is a foul (Old EPA 5); elsewhere it only does not count for going on
     * (WPA 4.5, WEPF 6d) */
    opponentBallPottedIsFoul: boolean;
    /** Balls of both groups potted on an open table: the called ball (WPA 4.4), the group hit first (WEPF 6a(4)),
     * the player chooses (Old EPA 4(E)) */
    groupsWhenBothPotted: 'called' | 'firstHit' | 'choose';
    /** After a foul: one visit with the cue ball in hand (WPA 4.9, WEPF 6e), or two visits, the first shot free
     * (Old EPA 6) */
    foulPenalty: 'ballInHand' | 'twoVisits';
    /** The cue ball in hand after a foul: anywhere (WPA 4.9, WEPF 6e) or in baulk (Old EPA 6(B)) */
    inHandZone: CueBallZone;
    /** The ball and the pocket are called (WPA 4.6) */
    callShot: boolean;
    /** Potting the 8 together with another ball loses (Old EPA 7) */
    eightWithOtherBallLoses: boolean;
    groupNames: Record<PoolGroup, string>;
    /** 45 seconds a shot and one extension of 15 per frame (WEPF 6j); WPA 3.14 only against slow play, with the
     * limit of the tournament */
    shotClock: ShotClock | null;
}

/** WPA Rules of Play, section 4 (8-Ball) */
export const WPA_EIGHT_BALL: EightBallOptions = {
    break: 'wpa',
    breakZone: 'kitchen',
    railAfterContact: true,
    pushIntoTouchingIsFoul: false,
    opponentBallPottedIsFoul: false,
    groupsWhenBothPotted: 'called',
    foulPenalty: 'ballInHand',
    inHandZone: 'anywhere',
    callShot: true,
    eightWithOtherBallLoses: false,
    groupNames: { low: 'Pełne', high: 'Połówki' },
    shotClock: null,
};

/** WEPF/IEPF International Eightball Rules Rev 2c */
export const WEPF_EIGHT_BALL: EightBallOptions = {
    break: 'wepf',
    breakZone: 'baulk',
    railAfterContact: true,
    pushIntoTouchingIsFoul: true,
    opponentBallPottedIsFoul: false,
    groupsWhenBothPotted: 'firstHit',
    foulPenalty: 'ballInHand',
    inHandZone: 'anywhere',
    callShot: false,
    eightWithOtherBallLoses: false,
    // WEPF plays with reds and yellows; here the numbered set (red and yellow balls only in English pool)
    groupNames: { low: 'Pełne', high: 'Połówki' },
    shotClock: { seconds: 45, extension: 15 },
};

/** Old EPA Rules (1991): English pool with two visits */
export const ENGLISH_EIGHT_BALL: EightBallOptions = {
    break: 'english',
    breakZone: 'baulk',
    railAfterContact: false,
    pushIntoTouchingIsFoul: true,
    opponentBallPottedIsFoul: true,
    groupsWhenBothPotted: 'choose',
    foulPenalty: 'twoVisits',
    inHandZone: 'baulk',
    callShot: false,
    eightWithOtherBallLoses: true,
    groupNames: { low: 'Czerwone', high: 'Żółte' },
    shotClock: null,
};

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
    /** The first shot of the first visit after a foul: any ball may be hit first (Old EPA 6(C)) */
    readonly freeShot: boolean;
}

interface Shot {
    cueBallPotted: boolean;
    potted: number[];
    firstNumber: number | null;
    eightPotted: boolean;
}

/**
 * Rules of 8-ball: groups, the 8 last; the variants differ by the options.
 */
export class SnookrEightBallRuleset implements SnookrRuleset<EightBallState> {
    readonly shotClock?: ShotClock;

    constructor(private readonly options: EightBallOptions, private readonly env: PoolEnvironment) {
        this.shotClock = options.shotClock ?? undefined;
    }

    /**
     * WEPF 6j: the time ran out, a standard foul; the cue ball has not moved.
     */
    timeFoul(state: EightBallState, context: RulesContext): ShotOutcome<EightBallState> {
        return this.foulChoices(state, 'Czas na uderzenie minął', false, context);
    }

    startFrame(breaker: number): EightBallState {
        return breakState(breaker, this.options.breakZone);
    }

    evaluate(state: EightBallState, shotData: SnookrShotData, context: RulesContext): ShotOutcome<EightBallState> {
        const shot = this.readShot(shotData, context);
        const result = state.isBreak ? this.afterBreak(state, shot, shotData, context) : this.afterShot(state, shot, shotData, context);
        // who plays the 8 now; a re-rack starts from scratch
        return {
            ...result,
            choices: result.choices.map(next => next.rerack ? next : { ...next, state: { ...next.state, cleared: this.cleared(next.state, context) } }),
        };
    }

    judge(state: EightBallState, shotData: SnookrShotData): 'scoring' | 'foul' | 'neutral' {
        const { numberOf } = this.env;
        const first = shotData.getFirstTouched();
        const potted = shotData.getBallsPotted().map(numberOf);
        if (potted.includes(0) || (first && !state.isBreak && !this.isBallOn(state, first))) {
            return 'foul';
        }
        const own = state.groups?.[state.player];
        return potted.some(ballNumber => ballNumber !== 0 && (!own || groupOf(ballNumber) === own || state.cleared[state.player])) ? 'scoring' : 'neutral';
    }

    isBallOn(state: EightBallState, ball: SnookrBall): boolean {
        const ballNumber = this.env.numberOf(ball);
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

    getNotes(state: EightBallState, _context: RulesContext, phase: NotesPhase): [BoardNote[], BoardNote[]] {
        const notes: [BoardNote[], BoardNote[]] = [[], []];
        [0, 1].forEach(player => {
            if (state.groups) {
                notes[player].push(state.cleared[player] ? { text: 'Na ósemkę', tone: 'gold' } : { text: this.options.groupNames[state.groups[player]] });
            }
        });
        const current = notes[state.player];
        if (!state.groups && !state.isBreak) {
            current.push({ text: 'Stół otwarty' });
        }
        if (state.isBreak) {
            current.push({ text: 'Rozbicie' });
        }
        if (state.visits > 1) {
            current.push({ text: 'Wizyty:', value: state.visits, tone: 'good' });
        }
        if (state.freeShot && phase !== 'rolling') {
            current.push({ text: 'Free shot', tone: 'good' });
        }
        return notes;
    }

    private readShot(shotData: SnookrShotData, context: RulesContext): Shot {
        const { numberOf } = this.env;
        const pottedBalls = shotData.getLog().getPotted().filter(ball => ball !== context.cueBall);
        // balls potted without a log entry (e.g. in tests) come after the logged ones
        shotData.getBallsPotted().forEach(ball => {
            if (ball !== context.cueBall && !pottedBalls.includes(ball)) {
                pottedBalls.push(ball);
            }
        });
        const potted = pottedBalls.map(numberOf);
        const first = shotData.getFirstTouched();
        return {
            cueBallPotted: !!shotData.getBallsPotted().filter(ball => ball === context.cueBall).count(),
            potted,
            firstNumber: first ? numberOf(first) : null,
            eightPotted: potted.includes(8),
        };
    }

    private eightBall(context: RulesContext): SnookrBallSet {
        return context.balls.filter(ball => this.env.numberOf(ball) === 8);
    }

    // ---------------------------------------------------------------- the break

    private afterBreak(state: EightBallState, shot: Shot, shotData: SnookrShotData, context: RulesContext): ShotOutcome<EightBallState> {
        switch (this.options.break) {
            case 'wpa':
                return this.afterWpaBreak(state, shot, shotData, context);
            case 'wepf':
                return this.afterWepfBreak(state, shot, context);
            case 'english':
                return this.afterEnglishBreak(state, shot, shotData, context);
        }
    }

    /**
     * WPA 4.3: a pot or four object balls to the rails (a pocketed ball counts as driven to a rail, WPA 2.7).
     */
    private afterWpaBreak(state: EightBallState, shot: Shot, shotData: SnookrShotData, context: RulesContext): ShotOutcome<EightBallState> {
        const breaker = state.player;
        const incoming = 1 - breaker;
        const [breakerName, incomingName] = [context.names[breaker], context.names[incoming]];
        const toRails = new Set([...shotData.getLog().getObjectBallsToCushion(), ...shotData.getBallsPotted().not(context.cueBall).map(ball => ball)]).size;
        const kitchen = 'kitchen';

        if (!shot.potted.length && toRails < 4) {
            // WPA 4.3(d): the incoming player accepts the table, re-racks and breaks, or has the breaker re-break
            return outcome([
                choice(`${incomingName} gra z tej pozycji${shot.cueBallPotted ? `, ${describeInHand(kitchen)}` : ''}`, playState(state, incoming, shot.cueBallPotted ? kitchen : null)),
                rerack(`Nowe ustawienie, rozbija ${incomingName}`, breakState(incoming, this.options.breakZone)),
                rerack(`Nowe ustawienie, rozbija ${breakerName}`, breakState(breaker, this.options.breakZone)),
            ], { title: `Nieprawidłowe rozbicie · decyduje ${incomingName}`, description: `Bez wbitej bili do band doszło ${toRails} z 4 wymaganych bil.` });
        }

        if (shot.eightPotted && shot.cueBallPotted) {
            // WPA 4.3(f): the 8 and the cue ball - the incoming player has the 8 spotted and the cue ball behind
            // the head string, or re-breaks
            return outcome([
                choice(`${incomingName} gra, ósemka wraca, ${describeInHand(kitchen)}`, playState(state, incoming, kitchen)),
                rerack(`Nowe ustawienie, rozbija ${incomingName}`, breakState(incoming, this.options.breakZone)),
            ], { title: `Ósemka i biała na rozbiciu · decyduje ${incomingName}`, description: 'Faul na rozbiciu.' }, this.eightBall(context));
        }

        if (shot.eightPotted) {
            // WPA 4.3(e): the breaker has the 8 spotted and continues, or re-breaks
            return outcome([
                choice(`${breakerName} gra dalej, ósemka wraca`, playState(state, breaker, null)),
                rerack(`Nowe ustawienie, rozbija ${breakerName}`, breakState(breaker, this.options.breakZone)),
            ], { title: `Ósemka na rozbiciu · decyduje ${breakerName}`, description: '' }, this.eightBall(context));
        }

        if (shot.cueBallPotted) {
            // WPA 4.3(h): a foul on the break, the cue ball in hand behind the head string
            return foulOutcome(`Biała w łuzie na rozbiciu`, incomingName, [choice(`${incomingName} gra, ${describeInHand(kitchen)}`, playState(state, incoming, kitchen))]);
        }

        // WPA 4.3(c): a pot on a legal break continues, the table stays open
        return single(playState(state, shot.potted.length ? breaker : incoming, null));
    }

    /**
     * WEPF 4f-4j: three points - one for a potted object ball, one for an object ball over the centre line.
     */
    private afterWepfBreak(state: EightBallState, shot: Shot, context: RulesContext): ShotOutcome<EightBallState> {
        const breaker = state.player;
        const incoming = 1 - breaker;
        const [breakerName, incomingName] = [context.names[breaker], context.names[incoming]];
        const { table } = this.env;
        const overCentre = context.balls.unpotted().not(context.cueBall)
            .filter(ball => table.along(ball.getPosition()) - ball.getBallRadius() > table.length / 2).count();
        const points = shot.potted.length + overCentre;

        if (points < 3) {
            // WEPF 4g: re-rack; the opponent breaks or gives the break back
            return outcome([
                rerack(`Rozbija ${incomingName}`, breakState(incoming, this.options.breakZone)),
                rerack(`Rozbija ponownie ${breakerName}`, breakState(breaker, this.options.breakZone)),
            ], { title: `Nieprawidłowe rozbicie · decyduje ${incomingName}`, description: `Rozbicie dało ${points} z 3 wymaganych punktów, bile zostaną ustawione od nowa.` });
        }

        // WEPF 4i: the 8 is always re-spotted
        const respot = shot.eightPotted ? this.eightBall(context) : new SnookrBallSet();
        if (shot.cueBallPotted) {
            // WEPF 4j(1): in-off on a legal break - loss of turn, the cue ball in hand in baulk
            return { ...foulOutcome('Biała w łuzie na rozbiciu', incomingName, [choice(`${incomingName} gra, ${describeInHand('baulk')}`, playState(state, incoming, 'baulk'))]), ballsToRespot: respot };
        }
        // WEPF 4i: the 8 as the only ball potted - the turn passes; other balls potted - the breaker continues
        const continues = shot.potted.some(ballNumber => ballNumber !== 8);
        return { ...single(playState(state, continues ? breaker : incoming, null)), ballsToRespot: respot };
    }

    /**
     * Old EPA 4: a pot or two object balls to a cushion; the 8 on the break re-racks.
     */
    private afterEnglishBreak(state: EightBallState, shot: Shot, shotData: SnookrShotData, context: RulesContext): ShotOutcome<EightBallState> {
        const breaker = state.player;
        const incoming = 1 - breaker;
        const [breakerName, incomingName] = [context.names[breaker], context.names[incoming]];

        if (shot.eightPotted) {
            // Old EPA 4(D): re-rack, the same player breaks, no penalty
            return outcome([rerack('Graj', breakState(breaker, this.options.breakZone))], { title: 'Ósemka na rozbiciu', description: `Nowe ustawienie, ponownie rozbija ${breakerName}.` });
        }

        const toCushion = shotData.getLog().getObjectBallsToCushion().length;
        if (!shot.potted.length && toCushion < 2) {
            // Old EPA 4: a foul break - re-rack, the opponent breaks with two visits
            return outcome([rerack('Graj', { ...breakState(incoming, this.options.breakZone), visits: 2 })], {
                title: 'Faul na rozbiciu',
                description: `Do bandy doszło ${toCushion} z 2 wymaganych bil. Nowe ustawienie, rozbija ${incomingName} i ma dwie wizyty.`,
            });
        }

        if (shot.cueBallPotted) {
            // Old EPA 5, 6: in-off - two visits for the opponent; balls potted on a foul do not decide the groups (4(G))
            return this.foulChoices(state, 'Biała w łuzie', true, context);
        }

        if (!shot.potted.length) {
            return single(playState(state, incoming, null));
        }
        // Old EPA 4(E): the first legal pot decides the groups
        return this.withGroups(state, shot, context, groups => single(playState({ ...state, groups }, breaker, null)));
    }

    // ---------------------------------------------------------------- shots after the break

    private afterShot(state: EightBallState, shot: Shot, shotData: SnookrShotData, context: RulesContext): ShotOutcome<EightBallState> {
        const player = state.player;
        const foul = this.findFoul(state, shot, shotData);

        if (shot.eightPotted) {
            return this.eightPotted(state, shot, shotData, foul, context);
        }
        if (foul) {
            return this.foulChoices(state, foul, shot.cueBallPotted, context);
        }

        const call = shotData.getCall();
        if (!state.groups) {
            // the first legal pot decides the groups (WPA 4.4 the called ball, WEPF 6a, Old EPA 4(E))
            const assigning = this.options.callShot && call?.ball ? (shot.potted.includes(this.env.numberOf(call.ball)) && !call.safety) : shot.potted.length > 0;
            if (!assigning) {
                return this.endOfVisit(state);
            }
            return this.withGroups(state, shot, context, groups => single(playState({ ...state, groups }, player, null)), shotData);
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
    private findFoul(state: EightBallState, shot: Shot, shotData: SnookrShotData): string | null {
        const first = shotData.getFirstTouched();
        if (!first) {
            return 'Nie trafiono żadnej bili';
        }
        if (!this.isBallOn(state, first)) {
            return `Pierwsza trafiona bila: ${shot.firstNumber}`;
        }
        if (shot.cueBallPotted) {
            return 'Biała w łuzie';
        }
        if (this.options.pushIntoTouchingIsFoul && shotData.getPushedBall()) {
            return 'Uderzenie w stykającą się bilę';
        }
        const eightOn = state.cleared[state.player];
        const legalPot = shot.potted.some(ballNumber => ballNumber !== 8 || eightOn);
        if (this.options.railAfterContact && !legalPot && !shotData.getLog().isRailAfterContact()) {
            return 'Po trafieniu żadna bila nie dotknęła bandy';
        }
        const own = state.groups?.[state.player];
        if (this.options.opponentBallPottedIsFoul && own && !state.freeShot && shot.potted.some(ballNumber => groupOf(ballNumber) === otherGroup(own))) {
            return 'Wbita bila przeciwnika';
        }
        return null;
    }

    /**
     * The 8 potted after the break: the frame is won or lost (WPA 4.8, WEPF 6f, Old EPA 7).
     */
    private eightPotted(state: EightBallState, shot: Shot, shotData: SnookrShotData, foul: string | null, context: RulesContext): ShotOutcome<EightBallState> {
        const player = state.player;
        const lost = (): ShotOutcome<EightBallState> => ({ ...single(state), winner: 1 - player });
        if (foul || !state.cleared[player]) {
            return lost();
        }
        const call = shotData.getCall();
        const eight = this.eightBall(context).first();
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
     * (WEPF 6b, Old EPA 4), any ball potted on the free shot (Old EPA 6(C)).
     */
    private continues(state: EightBallState, shot: Shot, shotData: SnookrShotData): boolean {
        const call = shotData.getCall();
        if (this.options.callShot && call) {
            if (call.safety || !call.ball) {
                return false;
            }
            const called = this.env.numberOf(call.ball);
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
     * called ball, WEPF 6a(4) the group hit first, Old EPA 4(E) the player chooses).
     */
    private withGroups(state: EightBallState, shot: Shot, context: RulesContext, next: (groups: Record<number, PoolGroup>) => ShotOutcome<EightBallState>, shotData?: SnookrShotData): ShotOutcome<EightBallState> {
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
                return next(assign(groupOf(called ? this.env.numberOf(called) : shot.potted[0]) ?? pottedGroups[0]));
            }
            case 'choose':
                return {
                    ...outcome(pottedGroups.map(group => choice(this.options.groupNames[group], playState({ ...state, groups: assign(group) }, player, null))), {
                        title: `Wbite bile obu grup · wybiera ${context.names[player]}`,
                        description: 'Wybierz swoją grupę.',
                    }),
                };
        }
    }

    /**
     * No pot, no foul: the second visit (Old EPA 6) or the other player.
     */
    private endOfVisit(state: EightBallState): ShotOutcome<EightBallState> {
        if (state.visits > 1) {
            return single({ ...state, isBreak: false, inHand: null, visits: state.visits - 1, freeShot: false });
        }
        return single(playState(state, 1 - state.player, null));
    }

    /**
     * After a foul the other player: the cue ball in hand (WPA 4.9, WEPF 6e), or two visits with a free shot and
     * the cue ball where it lies or in baulk (Old EPA 6).
     */
    private foulChoices(state: EightBallState, foul: string, cueBallPotted: boolean, context: RulesContext): ShotOutcome<EightBallState> {
        const incoming = 1 - state.player;
        const incomingName = context.names[incoming];
        const zone = this.options.inHandZone;
        if (this.options.foulPenalty === 'ballInHand') {
            return foulOutcome(foul, incomingName, [choice(`${incomingName} gra, ${describeInHand(zone)}`, playState(state, incoming, zone))]);
        }
        const twoVisits = (inHand: CueBallZone | null): EightBallState => ({ ...playState(state, incoming, inHand), visits: 2, freeShot: true });
        const inHand = choice(`${incomingName} gra, dwie wizyty, ${describeInHand(zone)}`, twoVisits(zone));
        return foulOutcome(foul, incomingName, cueBallPotted ? [inHand] : [choice(`${incomingName} gra, dwie wizyty, biała z miejsca`, twoVisits(null)), inHand]);
    }

    /**
     * Who has potted their whole group, after the shot.
     */
    private cleared(state: EightBallState, context: RulesContext): [boolean, boolean] {
        const groups = state.groups;
        if (!groups) {
            return [false, false];
        }
        const left = objectNumbers(context.balls.unpotted(), this.env.numberOf);
        return [0, 1].map(player => !left.some(ballNumber => groupOf(ballNumber) === groups[player])) as [boolean, boolean];
    }
}

function breakState(breaker: number, zone: CueBallZone): EightBallState {
    return { player: breaker, breaker, isBreak: true, groups: null, cleared: [false, false], inHand: zone, visits: 1, freeShot: false };
}

/**
 * State of the next shot of the player: after the break, one visit.
 */
function playState(state: EightBallState, player: number, inHand: CueBallZone | null): EightBallState {
    const visits = player === state.player ? state.visits : 1;
    return { ...state, player, isBreak: false, inHand, visits, freeShot: false };
}

function choice(label: string, state: EightBallState): ShotChoice<EightBallState> {
    return { label, state, cueBallInHand: state.inHand !== null };
}

function rerack(label: string, state: EightBallState): ShotChoice<EightBallState> {
    return { ...choice(label, state), rerack: true };
}

function outcome(choices: ShotChoice<EightBallState>[], question: ShotOutcome<EightBallState>['question'], ballsToRespot = new SnookrBallSet()): ShotOutcome<EightBallState> {
    return { points: [0, 0], ballsToRespot, winner: null, choices, question };
}

function single(state: EightBallState): ShotOutcome<EightBallState> {
    return outcome([choice('', state)], null);
}

function foulOutcome(foul: string, incomingName: string, choices: ShotChoice<EightBallState>[]): ShotOutcome<EightBallState> {
    return outcome(choices.length === 1 ? [{ ...choices[0], label: 'Graj' }] : choices, {
        title: `Faul: ${foul}${choices.length > 1 ? ` · decyduje ${incomingName}` : ''}`,
        description: choices.length === 1 ? choices[0].label : '',
    });
}
