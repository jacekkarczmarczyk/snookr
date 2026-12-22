import type { SnookrBall } from './SnookrBall';
import { SnookrBallSet } from './SnookrBallSet';
import type { BoardNote, CallOptions, CueBallZone, FrameState, NotesPhase, RulesContext, ShotChoice, ShotOutcome, SnookrRuleset } from './SnookrRuleset';
import type { SnookrShotData } from './SnookrShotData';
import { describeInHand } from './snookrPool';
import type { PoolEnvironment } from './snookrPool';
import { TIME_FOUL } from './snookrTexts';

/**
 * The pool games played for points. Source: WPA Rules of Play (2026), sections 7 (14.1 Continuous), 12
 * (One-Pocket) and 13 (Bank Pool).
 */
export interface PointsOptions {
    game: 'straight' | 'bank' | 'onePocket';
    /** Points needed to win */
    target: number;
}

/** WPA 7: 14.1 continuous to the given score */
export function straightPool(target = 100): PointsOptions {
    return { game: 'straight', target };
}

/** WPA 13.2: short rack bank pool (nine balls) to five, full rack (fifteen balls) to eight */
export const BANK_POOL_SHORT: PointsOptions = { game: 'bank', target: 5 };
export const BANK_POOL_FULL: PointsOptions = { game: 'bank', target: 8 };

/** WPA 12: one-pocket to eight balls */
export const ONE_POCKET: PointsOptions = { game: 'onePocket', target: 8 };

export interface PointsState extends FrameState {
    readonly player: number;
    readonly breaker: number;
    /** The (opening) break shot */
    readonly isBreak: boolean;
    readonly inHand: CueBallZone | null;
    /** Standard fouls in a row of each player (WPA 3.13) */
    readonly fouls: readonly [number, number];
    /** Balls scored by each player, kept as the markers of the score (WPA 12.5, 13.6) */
    readonly held: readonly [readonly SnookrBall[], readonly SnookrBall[]];
    /** Balls owed by each player for fouls without a scored ball to spot (WPA 12.5, 13.6) */
    readonly owed: readonly [number, number];
    /** Balls to spot at the end of the turn (WPA 12.6, 13.7) */
    readonly pendingSpot: readonly SnookrBall[];
    /** One-pocket: the foot pocket of each player (WPA 12.3) */
    readonly pockets: readonly [number, number] | null;
}

interface Shot {
    cueBallPotted: boolean;
    potted: SnookrBall[];
    first: SnookrBall | null;
}

/** What the shot changes before the turn goes on or passes */
interface Tally {
    points: [number, number];
    held: [SnookrBall[], SnookrBall[]];
    owed: [number, number];
    spot: SnookrBall[];
}

/**
 * Rules of the pool games for points: 14.1, bank pool, one-pocket.
 */
export class SnookrPointsRuleset implements SnookrRuleset<PointsState> {
    constructor(private readonly options: PointsOptions, private readonly env: PoolEnvironment) {
    }

    startFrame(breaker: number): PointsState {
        return {
            player: breaker,
            breaker,
            isBreak: true,
            // WPA 7.3(a), 12.3, 13.3: the cue ball in hand above the head string
            inHand: 'kitchen',
            fouls: [0, 0],
            held: [[], []],
            owed: [0, 0],
            pendingSpot: [],
            pockets: null,
        };
    }

    evaluate(state: PointsState, shotData: SnookrShotData, context: RulesContext): ShotOutcome<PointsState> {
        const shot = this.readShot(shotData, context);
        const pocketed = this.options.game === 'onePocket' && !state.pockets ? { ...state, pockets: this.choosePockets(state.player, shotData, context) } : state;
        switch (this.options.game) {
            case 'straight':
                return this.straight(pocketed, shot, shotData, context);
            case 'bank':
                return this.bank(pocketed, shot, shotData, context);
            case 'onePocket':
                return this.onePocket(pocketed, shot, shotData, context);
        }
    }

    judge(_state: PointsState, shotData: SnookrShotData): 'scoring' | 'foul' | 'neutral' {
        const potted = shotData.getBallsPotted().map(this.env.numberOf);
        if (potted.includes(0)) {
            return 'foul';
        }
        return potted.length ? 'scoring' : 'neutral';
    }

    isBallOn(_state: PointsState, ball: SnookrBall): boolean {
        // any object ball may be played (WPA 3.2 is not a foul in these games)
        return this.env.numberOf(ball) !== 0;
    }

    cueBallZone(state: PointsState): CueBallZone {
        return state.inHand ?? 'kitchen';
    }

    /**
     * 14.1: the ball and the pocket or "safety" (WPA 7.5), the break too when the player calls it (7.3); bank pool:
     * the ball, the rails in order and the pocket, not on the break (13.3, 13.5); one-pocket: the breaker chooses
     * a foot pocket (12.3), later nothing is called.
     */
    callOptions(state: PointsState): CallOptions | null {
        switch (this.options.game) {
            case 'straight':
                return { pocket: true, safety: true };
            case 'bank':
                return state.isBreak ? null : { pocket: true, safety: false, rails: true };
            case 'onePocket':
                return state.isBreak && !state.pockets ? { pocket: false, safety: false, pocketChoice: [...this.env.table.footPockets] } : null;
        }
    }

    /**
     * The shot clock ran out: a standard foul (WPA 3.14) of the game - one point in 14.1 (7.9), one point and a ball
     * spotted or owed in bank pool and one-pocket (12.5, 13.6).
     */
    timeFoul(state: PointsState, context: RulesContext): ShotOutcome<PointsState> {
        const shot: Shot = { cueBallPotted: false, potted: [], first: null };
        if (this.options.game === 'straight') {
            return this.straightFoul(state, TIME_FOUL, shot, context);
        }
        return this.foulWithPenalty(state, TIME_FOUL, shot, { points: [0, 0], held: copyHeld(state), owed: [...state.owed], spot: [...state.pendingSpot] }, context);
    }

    getNotes(state: PointsState, _context: RulesContext, _phase: NotesPhase): [BoardNote[], BoardNote[]] {
        const notes: [BoardNote[], BoardNote[]] = [[], []];
        if (state.isBreak) {
            notes[state.player].push({ text: 'Rozbicie' });
        }
        [0, 1].forEach(player => {
            if (state.owed[player]) {
                notes[player].push({ text: 'Bile do oddania:', value: state.owed[player], tone: 'warning' });
            }
            if (state.fouls[player] === 2) {
                notes[player].push({ text: 'Dwa faule z rzędu', tone: 'warning' });
            }
            if (state.pockets) {
                notes[player].push({ text: 'Łuza:', value: state.pockets[player] === this.env.table.footPockets[0] ? 'lewa' : 'prawa' });
            }
        });
        notes.forEach(playerNotes => playerNotes.push({ text: 'Gra do:', value: this.options.target }));
        return notes;
    }

    // ---------------------------------------------------------------- 14.1

    /**
     * WPA 7: one point for the called ball and one for every other ball potted with it; balls pocketed on fouls,
     * safeties or without the called ball are spotted; after fourteen balls the rack is formed again.
     */
    private straight(state: PointsState, shot: Shot, shotData: SnookrShotData, context: RulesContext): ShotOutcome<PointsState> {
        const player = state.player;
        const incoming = 1 - player;
        const [playerName, incomingName] = [context.names[player], context.names[incoming]];
        const call = shotData.getCall();
        // the break is called only when the player says so
        const calledMade = !call?.safety && (!state.isBreak || !!call?.ball) && this.calledShotMade(shot, shotData);
        const log = shotData.getLog();

        if (state.isBreak && !calledMade) {
            // WPA 7.3(b): without a called ball the cue ball and two object balls must reach a rail after the contact
            const afterContact = log.getCushionsAfterContact();
            const cueBallToRail = afterContact.some(event => event.ball === context.cueBall);
            const objectBallsToRail = new Set(afterContact.filter(event => event.ball !== context.cueBall).map(event => event.ball)).size;
            if (!cueBallToRail || objectBallsToRail < 2) {
                // WPA 7.10: a breaking foul costs two points; the opponent accepts the table or has the breaker break again
                const accept = this.turn(state, incoming, shot.cueBallPotted ? 'kitchen' : null, state.fouls);
                return this.result({ points: perPlayer(player, -2), held: copyHeld(state), owed: [...state.owed], spot: shot.potted }, [
                    choice(`${incomingName} gra z tej pozycji${shot.cueBallPotted ? `, ${describeInHand('kitchen')}` : ''}`, accept),
                    { ...choice(`${playerName} rozbija ponownie`, { ...this.startFrame(player), fouls: state.fouls }), rerack: true },
                ], { title: `Faul na rozbiciu: −2 · decyduje ${incomingName}`, description: 'Biała i dwie bile muszą dojść do band.' });
            }
        }

        const foul = this.standardFoul(state, shot, shotData);
        if (foul) {
            return this.straightFoul(state, foul, shot, context);
        }

        const fouls = withCount(state.fouls, player, 0);
        if (!calledMade) {
            // WPA 7.5, 7.6: a safety or a pot without the called ball - the balls are spotted, the turn passes
            return this.result({ points: [0, 0], held: copyHeld(state), owed: [...state.owed], spot: shot.potted }, [choice('', this.turn(state, incoming, null, fouls))]);
        }

        // WPA 7.7: the called ball and every other ball potted with it
        const points = perPlayer(player, shot.potted.length);
        if (context.scores[player] + points[player] >= this.options.target) {
            return { ...this.result({ points, held: copyHeld(state), owed: [...state.owed], spot: [] }, [choice('', this.turn(state, player, null, fouls))]), winner: player };
        }
        const left = context.balls.unpotted().not(context.cueBall).count();
        const next = this.turn(state, player, null, fouls);
        // WPA 7.4, 7.8: after fourteen balls (or all fifteen) the potted balls are racked again
        return this.result({ points, held: copyHeld(state), owed: [...state.owed], spot: [] }, [left <= 1 ? { ...choice('', next), rerackPotted: true } : choice('', next)]);
    }

    /**
     * WPA 7.9: one point; the cue ball stays, after a scratch it is in hand above the head string. WPA 7.11: the third
     * foul costs one point and fifteen more; all balls re-racked, the offender breaks.
     */
    private straightFoul(state: PointsState, foul: string, shot: Shot, context: RulesContext): ShotOutcome<PointsState> {
        const player = state.player;
        const playerName = context.names[player];
        const fouls = withCount(state.fouls, player, state.fouls[player] + 1);
        if (fouls[player] >= 3) {
            return this.result({ points: perPlayer(player, -16), held: copyHeld(state), owed: [...state.owed], spot: [] }, [
                { ...choice('Graj', { ...this.startFrame(player), fouls: withCount(fouls, player, 0) }), rerack: true },
            ], { title: `Faul: ${foul}`, description: `Trzeci faul z rzędu: ${playerName} −16, nowe ustawienie, ${playerName} rozbija.` });
        }
        return this.foulResult(state, foul, shot, fouls, { points: perPlayer(player, -1), held: copyHeld(state), owed: [...state.owed], spot: shot.potted }, context);
    }

    // ---------------------------------------------------------------- bank pool

    /**
     * WPA 13: a point for each valid bank; other potted balls are spotted after the turn.
     */
    private bank(state: PointsState, shot: Shot, shotData: SnookrShotData, context: RulesContext): ShotOutcome<PointsState> {
        const player = state.player;
        const incoming = 1 - player;
        const [playerName, incomingName] = [context.names[player], context.names[incoming]];
        const tally: Tally = { points: [0, 0], held: copyHeld(state), owed: [...state.owed], spot: [...state.pendingSpot] };

        if (state.isBreak && !shot.cueBallPotted) {
            const toRails = new Set([...shotData.getLog().getObjectBallsToCushion(), ...shot.potted]).size;
            if (!shot.potted.length && toRails < 4) {
                // WPA 13.3: an illegal break - the opponent takes the balls in position or has the breaker break again
                return this.result(tally, [
                    choice(`${incomingName} gra z tej pozycji`, this.turn(state, incoming, null, state.fouls)),
                    { ...choice(`${playerName} rozbija ponownie`, { ...this.startFrame(player), fouls: state.fouls, held: state.held, owed: state.owed }), rerack: true },
                ], { title: `Nieprawidłowe rozbicie · decyduje ${incomingName}`, description: `Bez wbitej bili do band doszło ${toRails} z 4 wymaganych bil.` });
            }
            // WPA 13.3: a pot on a legal break continues; the balls do not count (13.6)
            return this.goOn(state, { ...tally, spot: [...tally.spot, ...shot.potted] }, shot.potted.length > 0, withCount(state.fouls, player, 0), context);
        }

        const foul = this.standardFoul(state, shot, shotData);
        if (foul) {
            return this.foulWithPenalty(state, foul, shot, { ...tally, spot: [...tally.spot, ...shot.potted] }, context);
        }

        const bankBall = this.validBank(shot, shotData, context);
        if (bankBall) {
            this.score(tally, player, bankBall);
        }
        tally.spot.push(...shot.potted.filter(potted => potted !== bankBall));
        return this.goOn(state, tally, !!bankBall, withCount(state.fouls, player, 0), context);
    }

    /**
     * WPA 13.5: the called ball is hit first by the cue ball (before any other ball or rail), touches no other
     * ball and the cue ball only once, reaches the called rails in order (rails next to the pocket as it drops
     * do not count) and goes into the called pocket. Without a call: the first ball hit, banked off any rail.
     */
    private validBank(shot: Shot, shotData: SnookrShotData, context: RulesContext): SnookrBall | null {
        const log = shotData.getLog();
        const call = shotData.getCall();
        const target = call?.ball ?? shot.first;
        const contact = log.getFirstContact();
        if (!target || !contact || contact.ball !== target || !shot.potted.includes(target)) {
            return null;
        }
        const cueBallRailFirst = log.getEvents().slice(0, contact.index).some(event => event.type === 'cushion' && event.ball === context.cueBall);
        const contacts = log.getContactsOf(target);
        if (cueBallRailFirst || contacts.length !== 1) {
            return null;
        }
        const pocket = log.getPocketOf(target);
        if (pocket === null || (call?.pocket !== undefined && call.pocket !== pocket)) {
            return null;
        }
        const nextToPocket = this.env.table.railsNextTo(pocket);
        const rails = log.getCushionsOf(target).map(element => this.env.table.railOf(element)).filter((rail): rail is number => rail !== null);
        while (rails.length && nextToPocket.includes(rails[rails.length - 1])) {
            rails.pop();
        }
        if (!rails.length) {
            return null;
        }
        if (call?.rails && (call.rails.length !== rails.length || call.rails.some((rail, index) => rails[index] !== rail))) {
            return null;
        }
        return target;
    }

    // ---------------------------------------------------------------- one-pocket

    /**
     * WPA 12: a point for each ball in the own foot pocket; a ball in the opponent's pocket counts for the
     * opponent, also on a foul (unless the only foul is the scratch); balls in the other pockets are spotted.
     */
    private onePocket(state: PointsState, shot: Shot, shotData: SnookrShotData, context: RulesContext): ShotOutcome<PointsState> {
        const player = state.player;
        const opponent = 1 - player;
        const pockets = state.pockets!;
        const log = shotData.getLog();
        const tally: Tally = { points: [0, 0], held: copyHeld(state), owed: [...state.owed], spot: [...state.pendingSpot] };
        const foul = this.standardFoul({ ...state, isBreak: false }, shot, shotData);
        const onlyScratch = foul !== null && shot.cueBallPotted && this.standardFoul({ ...state, isBreak: false }, { ...shot, cueBallPotted: false }, shotData) === null;
        let ownPotted = 0;

        shot.potted.forEach(potted => {
            const pocket = log.getPocketOf(potted);
            if (pocket === pockets[player] && !foul) {
                ownPotted++;
                this.score(tally, player, potted);
            } else if (pocket === pockets[opponent] && !onlyScratch) {
                this.score(tally, opponent, potted);
            } else {
                // WPA 12.6: pocketed on a foul, in a side or head pocket
                tally.spot.push(potted);
            }
        });

        // WPA 12.11: a simultaneous win goes to the shooter
        const total = (who: number): number => context.scores[who] + tally.points[who];
        if (!foul && total(player) >= this.options.target) {
            return { ...this.result(tally, [choice('', this.turn(state, player, null, state.fouls))]), winner: player };
        }
        if (foul) {
            const afterFoul = this.foulWithPenalty(state, foul, shot, tally, context);
            return afterFoul.winner === null && total(opponent) >= this.options.target ? { ...afterFoul, winner: opponent } : afterFoul;
        }
        if (total(opponent) >= this.options.target) {
            return { ...this.result(tally, [choice('', this.turn(state, opponent, null, state.fouls))]), winner: opponent };
        }
        // WPA 12.4: the turn goes on while the player pockets balls in their pocket
        return this.goOn(state, tally, ownPotted > 0, withCount(state.fouls, player, 0), context);
    }

    /**
     * WPA 12.3: the breaker chooses a foot pocket (the called pocket of the break); otherwise the pocket on the
     * other side than the cue ball was placed.
     */
    private choosePockets(breaker: number, shotData: SnookrShotData, context: RulesContext): [number, number] {
        const [left, right] = this.env.table.footPockets;
        const called = shotData.getCall()?.pocket;
        const cueBallStart = shotData.getLog().getStart(context.cueBall) ?? context.cueBall.getPosition();
        const breakerPocket = called === left || called === right ? called : this.env.table.isLeftSide(cueBallStart) ? right : left;
        const pockets: [number, number] = [left, right];
        pockets[breaker] = breakerPocket;
        pockets[1 - breaker] = breakerPocket === left ? right : left;
        return pockets;
    }

    // ---------------------------------------------------------------- common

    private readShot(shotData: SnookrShotData, context: RulesContext): Shot {
        const potted = shotData.getLog().getPotted().filter(ball => ball !== context.cueBall);
        shotData.getBallsPotted().forEach(ball => {
            if (ball !== context.cueBall && !potted.includes(ball)) {
                potted.push(ball);
            }
        });
        return {
            cueBallPotted: !!shotData.getBallsPotted().filter(ball => ball === context.cueBall).count(),
            potted,
            first: shotData.getFirstTouched(),
        };
    }

    /**
     * Standard fouls: the cue ball potted (WPA 3.1), no ball hit or no rail after the contact without a pot (3.3).
     */
    private standardFoul(state: PointsState, shot: Shot, shotData: SnookrShotData): string | null {
        if (shot.cueBallPotted) {
            return 'Biała w łuzie';
        }
        if (!shot.first) {
            return 'Nie trafiono żadnej bili';
        }
        if (!state.isBreak && !shot.potted.length && !shotData.getLog().isRailAfterContact()) {
            return 'Po trafieniu żadna bila nie dotknęła bandy';
        }
        return null;
    }

    /**
     * The called ball went into the called pocket; without a call any pot counts as called (WPA 1.7).
     */
    private calledShotMade(shot: Shot, shotData: SnookrShotData): boolean {
        const call = shotData.getCall();
        if (!call?.ball) {
            return shot.potted.length > 0;
        }
        const pocketOk = call.pocket === undefined || shotData.getLog().getPocketOf(call.ball) === call.pocket;
        return shot.potted.includes(call.ball) && pocketOk;
    }

    /**
     * A ball scored: it cancels an owed ball (and is spotted) or is kept as a marker (WPA 12.5, 13.6).
     */
    private score(tally: Tally, player: number, ball: SnookrBall): void {
        tally.points[player]++;
        if (tally.owed[player] > 0) {
            tally.owed[player]--;
            tally.spot.push(ball);
        } else {
            tally.held[player].push(ball);
        }
    }

    /**
     * A foul in bank pool and one-pocket: one point - a scored ball is spotted, or the ball is owed (WPA 12.5,
     * 12.8, 13.6, 13.9); three fouls in a row lose the rack (12.9, 13.10).
     */
    private foulWithPenalty(state: PointsState, foul: string, shot: Shot, tally: Tally, context: RulesContext): ShotOutcome<PointsState> {
        const player = state.player;
        const fouls = withCount(state.fouls, player, state.fouls[player] + 1);
        tally.points[player]--;
        const penaltyBall = tally.held[player].pop();
        if (penaltyBall) {
            tally.spot.push(penaltyBall);
        } else {
            tally.owed[player]++;
        }
        if (fouls[player] >= 3) {
            return { ...this.result(tally, [choice('', this.turn(state, 1 - player, null, fouls))]), winner: 1 - player };
        }
        return this.foulResult(state, foul, shot, fouls, tally, context);
    }

    private foulResult(state: PointsState, foul: string, shot: Shot, fouls: [number, number], tally: Tally, context: RulesContext): ShotOutcome<PointsState> {
        const incoming = 1 - state.player;
        const inHand = shot.cueBallPotted ? 'kitchen' : null;
        const next = { ...this.turn(state, incoming, inHand, fouls), pendingSpot: [] };
        return this.result(tally, [choice('Graj', next)], {
            title: `Faul: ${foul}`,
            description: `${context.names[state.player]} −1. ${context.names[incoming]} gra${inHand ? `, ${describeInHand(inHand)}` : ' z tej pozycji'}`
                + (fouls[state.player] === 2 ? `. ${context.names[state.player]} ma dwa faule z rzędu` : ''),
        });
    }

    /**
     * The turn goes on or passes; the balls to spot are spotted when it passes, or when the table is cleared
     * (WPA 12.6, 13.7).
     */
    private goOn(state: PointsState, tally: Tally, continues: boolean, fouls: [number, number], context: RulesContext): ShotOutcome<PointsState> {
        const player = state.player;
        const winner = context.scores[player] + tally.points[player] >= this.options.target ? player : null;
        const objectBallsLeft = context.balls.unpotted().not(context.cueBall).count();
        const spotNow = !continues || objectBallsLeft === 0;
        const next = this.turn(state, continues ? player : 1 - player, null, fouls);
        return {
            ...this.result({ ...tally, spot: spotNow ? tally.spot : [] }, [choice('', { ...next, pendingSpot: spotNow ? [] : tally.spot })]),
            winner,
        };
    }

    private turn(state: PointsState, player: number, inHand: CueBallZone | null, fouls: readonly [number, number]): PointsState {
        return { ...state, player, isBreak: false, inHand, fouls };
    }

    private result(tally: Tally, choices: ShotChoice<PointsState>[], question: ShotOutcome<PointsState>['question'] = null): ShotOutcome<PointsState> {
        return {
            points: tally.points,
            ballsToRespot: new SnookrBallSet(tally.spot),
            winner: null,
            choices: choices.map(next => next.rerack ? next : { ...next, state: { ...next.state, held: tally.held, owed: tally.owed } }),
            question,
        };
    }
}

function perPlayer(player: number, points: number): [number, number] {
    const result: [number, number] = [0, 0];
    result[player] = points;
    return result;
}

function withCount(counts: readonly [number, number], player: number, count: number): [number, number] {
    const result: [number, number] = [counts[0], counts[1]];
    result[player] = count;
    return result;
}

function copyHeld(state: PointsState): [SnookrBall[], SnookrBall[]] {
    return [[...state.held[0]], [...state.held[1]]];
}

function choice(label: string, state: PointsState): ShotChoice<PointsState> {
    return { label, state, cueBallInHand: state.inHand !== null };
}
