import { toRaw } from 'vue';
import { railsOf } from '../shots/cueBridge';
import { pocketMouths } from '../shots/pocketAim';
import type { PocketMouth } from '../shots/pocketAim';
import { LineArc } from '../math/LineArc';
import { isGoodSafety, isOffCushion, isTrickPot, NearMiss } from '../sound/crowdMoments';
import { CrowdReaction } from '../sound/crowdReaction';
import type { AudioPlayer } from '../sound/AudioPlayer';
import type { TableBall } from '../physics/TableBall';
import type { Game } from '../table/Game';
import { isFoulMessage } from './matchStats';
import { BallSet, isSnookered } from '../rules';
import type { FrameState, Shot, ShotCall, ShotJudgment, ShotOutcome, ShotRecorder } from '../rules';
import type { TimeFrameData } from '../physics/TimeFrameData';

/**
 * The crowd at the table: what of the shot it claps for and what it groans at.
 */
export class TableCrowd {
    private readonly crowd = new CrowdReaction();
    /** Watches the ball played for a pot missed by a fraction (SNKR-120); null: not on this shot */
    private nearMiss: NearMiss | null = null;
    /** The player shot out of a snooker; the crowd waits for a legal hit */
    private snookered = false;

    constructor(private readonly audioPlayer: AudioPlayer) {
    }

    shotFired(game: Game, state: FrameState, call: ShotCall<TableBall> | null): void {
        this.crowd.reset();
        // not on the break, nor when no pot is played
        this.nearMiss = ('isBreak' in state && state.isBreak) || call?.safety || call?.pushOut ? null : new NearMiss(this.getMouths(game));
        this.snookered = !call?.pushOut && this.isPlayerSnookered(game, state);
    }

    /**
     * A step of the physics.
     *
     * @param alreadyTouched the cue ball has hit a ball before this step
     * @param judge what the rules say about the shot so far
     */
    step(game: Game, shotData: ShotRecorder<TableBall>, timeFrameData: TimeFrameData, alreadyTouched: boolean, judge: () => ShotJudgment): void {
        // the crowd at once, as the balls still roll: at every pot and at the first ball hit (SNKR-105)
        if (timeFrameData.getBallsPotted().count() || (!alreadyTouched && timeFrameData.getFirstTouched())) {
            const reaction = this.crowd.react(judge());
            this.play(reaction, reaction === 'applause' && isTrickPot(shotData, this.getPocketCentres(game), railsOf(game)));
        }
        const played = shotData.getFirstTouched();
        // legal in pool only once a ball got to a cushion (WPA 3.3); a wrong ball has made the crowd groan already
        if (played && this.snookered && (!game.getTable().getPoolLayout() || shotData.getLog().isRailAfterContact())) {
            this.applaudEscape(shotData);
        }
        if (played && this.nearMiss) {
            const cushions = timeFrameData.getEvents().flatMap(event => event.type === 'cushion' && toRaw(event.ball) === toRaw(played) ? [{ x: event.position.getX(), y: event.position.getY() }] : []);
            if (this.nearMiss.step(played, cushions)) {
                this.play(this.crowd.moment('nearMiss'));
            }
        }
    }

    /** The balls are at rest; before the balls of the outcome come back */
    shotCompleted(game: Game, state: FrameState, shotData: Shot<TableBall>, outcome: ShotOutcome<FrameState, TableBall>): void {
        // no ball hit; playing away from a touching ball on counts as hitting it (snooker), a push out needs none (WPA 5.4)
        if (!shotData.getFirstTouched() && !shotData.getCall()?.pushOut && !shotData.getTouchingBalls().some(ball => game.getRuleset().isBallOn(state, ball))) {
            this.play(this.crowd.react('foul'));
        }
        // the rules without a cushion after the contact
        if (this.snookered && shotData.getFirstTouched() && !isFoulMessage(outcome.message)) {
            this.applaudEscape(shotData);
        }
        if (this.isGoodSafety(game, shotData, outcome, state.player)) {
            this.play(this.crowd.moment('goodSafety'));
        }
    }

    private play(reaction: 'applause' | 'groan' | null, loud = false): void {
        if (reaction === 'applause') {
            this.audioPlayer.playApplause(loud);
        } else if (reaction === 'groan') {
            this.audioPlayer.playDisappointment();
        }
    }

    /** The ball on hit off a cushion out of a snooker (SNKR-120) */
    private applaudEscape(shotData: Shot<TableBall>): void {
        this.snookered = false;
        if (isOffCushion(shotData)) {
            this.play(this.crowd.moment('snookerEscape'));
        }
    }

    /** No ball on can be hit full in a straight line */
    private isPlayerSnookered(game: Game, state: FrameState): boolean {
        const cueBall = game.getCueBall();
        const balls = game.getBallSet().unpotted().map(ball => ball);
        const ballsOn = balls.filter(ball => ball !== cueBall && game.getRuleset().isBallOn(state, ball));
        return ballsOn.length > 0 && isSnookered(new BallSet(balls), new BallSet(ballsOn));
    }

    private getPocketCentres(game: Game): { x: number; y: number }[] {
        return game.getTable().getTablePots().getPots().map(pot => ({ x: pot.getCenter().getX(), y: pot.getCenter().getY() }));
    }

    /** The mouths of the pockets of the table */
    private getMouths(game: Game): PocketMouth[] {
        const pockets = this.getPocketCentres(game);
        const arcs = game.getTableBoundary().getBoundaryElements().flatMap(element => element instanceof LineArc
            ? [{ center: { x: element.getCenter().getX(), y: element.getCenter().getY() }, radius: element.getRadius() }]
            : []);
        return pocketMouths(pockets, arcs).filter(mouth => mouth !== null);
    }

    /** The shot left the other player snookered, or without a pot after a called safety (SNKR-120) */
    private isGoodSafety(game: Game, shotData: Shot<TableBall>, outcome: ShotOutcome<FrameState, TableBall>, player: number): boolean {
        const next = outcome.choices[0];
        if (outcome.choices.length !== 1 || outcome.message || outcome.winner !== null || next.state.player === player || next.cueBallInHand || shotData.getBallsPotted().length) {
            return false;
        }
        const cueBall = game.getCueBall();
        const balls = game.getBallSet().unpotted().map(ball => ball);
        const ballsOn = balls.filter(ball => ball !== cueBall && game.getRuleset().isBallOn(next.state, ball));
        return isGoodSafety({ cueBall, balls, ballsOn, mouths: this.getMouths(game), called: !!shotData.getCall()?.safety });
    }
}
