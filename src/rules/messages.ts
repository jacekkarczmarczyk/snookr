import type { Ball } from './ball';
import type { PoolGroup } from './pool/pool';
import type { CueBallZone } from './Ruleset';
import type { SnookerBallOn } from './snooker/ballOn';

/*
 * What the rules tell the players, as data: the game words it (and translates it). Players are given by their index
 * (0 or 1), the balls are the balls of the game.
 */

/**
 * The ball to hit first: the ball on of snooker, or the number of the lowest ball in the rotation games.
 */
export type BallOn = SnookerBallOn | { kind: 'number'; number: number };

/**
 * A foul of the shot.
 */
export type Foul =
    /** The cue ball hit no ball (WPBSA S3 R11(a)(vi), WPA 3.3) */
    | { kind: 'noBallHit' }
    /** The cue ball hit a ball not on first; with the ball on when the rules name one */
    | { kind: 'wrongBallFirst'; hit: Ball; ballOn?: BallOn }
    /** The cue ball went into a pocket */
    | { kind: 'cueBallPotted'; onBreak?: boolean }
    /** The cue ball was played into the ball it was touching (WPBSA S3 R8, WEPF 6o, Old EPA 8(A)) */
    | { kind: 'pushedTouching'; ball: Ball }
    /**
     * The opponent was left snookered by the nominated ball: after a free ball (WPBSA S3 R12(b)(ii)), or the colour
     * nominated after a red in Six Reds Snooker (R19(d))
     */
    | { kind: 'snookeredBehindNominated'; ball: Ball; freeBall: boolean }
    /** Balls not on potted */
    | { kind: 'wrongPot'; balls: Ball[] }
    /** A ball of the opponent's group potted (Old EPA 5, Blackball 8.13(a)) */
    | { kind: 'opponentBallPotted' }
    /** No pot and no ball reached a rail after the contact (WPA 3.3, WEPF 6p) */
    | { kind: 'noRailAfterContact' }
    /** No ball reached a cushion or a pocket (Snooker Shootout R17) */
    | { kind: 'noCushion' }
    /** No pot on the break and too few balls driven to the rails (WPA 5.3(b), 6.3(b)) */
    | { kind: 'breakRails'; reached: number; required: number }
    /** No pot on the break and too few balls over the centre line (Blackball 8.5(b)) */
    | { kind: 'breakCrossings'; reached: number; required: number }
    /** The shot clock ran out (WEPF 6j, WPA 3.14, Snooker Shootout R16) */
    | { kind: 'time' };

/** Misses in a row: this one and the most there may be */
export interface MissCount {
    count: number;
    max: number;
}

/**
 * One of the choices offered to the players (shown when there are several).
 */
export type ChoiceOption =
    /**
     * The player takes the next shot: plays, plays from the position left, plays again from the position (the
     * offender), plays on; with what follows from it
     */
    | {
        kind: 'turn';
        player: number;
        how: 'plays' | 'fromPosition' | 'again' | 'continues';
        ballOn?: BallOn;
        /** The cue ball in hand, in the zone */
        inHand?: CueBallZone;
        /** The 8 is spotted again (WPA 4.3(e), (f)) */
        eightSpotted?: boolean;
        /** Visits of the player (two after a foul in English pool, Old EPA 6) */
        visits?: number;
        /** The last miss of Six Reds Snooker (WPBSA S3 R19(b)) */
        miss?: MissCount;
    }
    /** The balls are racked again and the player breaks */
    | { kind: 'rerack'; breaker: number }
    /** A miss: the balls go back where they were and the offender plays again (WPBSA S3 R14) */
    | { kind: 'restore'; player: number; miss: MissCount }
    /** The player takes the group (balls of both groups potted, Old EPA 4(E)) */
    | { kind: 'group'; player: number; group: PoolGroup };

/**
 * What a break lacked: balls driven to the rails (WPA 4.3, 13.3), balls pocketed or over the head string (WPA 5.3(c),
 * Regulation 16), points (WEPF 4f), crossings of the head string (IHPA 6(c)), or balls driven to the rails or pocketed
 * on a soft break (IHPA 6, rules (b), (d))
 */
export interface BreakShortfall {
    unit: 'rails' | 'headString' | 'points' | 'crossings' | 'softBreak';
    reached: number;
    required: number;
}

/**
 * The message of the rules after a shot: the players read it, and choose when there are several choices.
 */
export type RulesMessage =
    /**
     * Snooker: the fouls, the penalty for the other player; the other player decides how the play goes on, or
     * (Snooker Shootout R15) plays from in hand anywhere; the warning before the last miss of Six Reds Snooker
     * (WPBSA S3 R19(b))
     */
    | { kind: 'snookerFoul'; offender: number; fouls: Foul[]; penalty: number; decides: boolean; inHandAnywhere: boolean; missWarning: boolean }
    /** Snooker Shootout R1: the time is up and the higher score wins */
    | { kind: 'timeUp'; scores: readonly [number, number]; winner: number }
    /** Snooker Shootout R14: a tie after the time is up or after the last black goes to the blue ball decider */
    | { kind: 'blueDecider'; after: 'timeUp' | 'lastBlack'; score: number; starter: number }
    /** Snooker Shootout R14: an attempt of the decider; the frame is won, or the other player tries */
    | { kind: 'deciderAttempt'; player: number; potted: boolean; pots: readonly [number, number]; winner: number | null; next: number }
    /** WPBSA S3 R4(b): a tie after the last black - the black is re-spotted, a drawn player starts */
    | { kind: 'respottedBlack'; score: number; starter: number }
    /**
     * Pool: the foul; the other player decides when there are several choices; the points the offender loses
     * (14.1, bank pool, one-pocket); the fouls in a row of the offender (WPA 3.13, the third one ends 14.1 with
     * a new rack, WPA 7.11)
     */
    | { kind: 'poolFoul'; offender: number; foul: Foul; decides: number | null; pointsLost?: number; foulsInRow?: number }
    /** Pool: an illegal break; the other player decides (WPA 4.3(d), 5.3(c), 13.3, WEPF 4g) */
    | { kind: 'illegalBreak'; decides: number; shortfall: BreakShortfall }
    /** Old EPA 4: a foul break - a new rack, the other player breaks with two visits */
    | { kind: 'breakFoulRerack'; breaker: number; shortfall: BreakShortfall }
    /** WPA 7.3(b), 7.10: a foul on the 14.1 break, the points lost; the other player decides */
    | { kind: 'straightBreakFoul'; decides: number; pointsLost: number }
    /** WPA 4.3(e), (f): the 8 potted on the break (with the cue ball: a foul); the player decides */
    | { kind: 'eightOnBreak'; decides: number; withCueBall: boolean }
    /** Old EPA 4(D), Blackball 8.5(c): the 8 potted on the break - a new rack, the same player breaks */
    | { kind: 'eightOnBreakRerack'; breaker: number }
    /** Old EPA 4(E): balls of both groups potted - the player chooses the group */
    | { kind: 'chooseGroup'; player: number }
    /** WPA 5.4, 6.4: after a push out the other player decides who shoots */
    | { kind: 'pushOut'; decides: number }
    /** WPA 6.6: a ball pocketed without making the called shot - the other player decides who shoots */
    | { kind: 'uncalledPot'; decides: number };

/**
 * A note under the panel of a player about the position or the frame.
 */
export type BoardNote =
    /** Snooker: no ball on can be hit full on both edges (WPBSA S2 R17); Blackball 8.1: no part of a ball on can be hit */
    | { kind: 'snookered' }
    /** Snooker: the player has a free ball (WPBSA S3 R12) */
    | { kind: 'freeBall' }
    /** Snooker: the cue ball touches a ball (WPBSA S3 R8) */
    | { kind: 'touchingBall' }
    /** Snooker: potting the ball on leaves the opponent needing snookers */
    | { kind: 'frameBall' }
    /** Snooker: the player cannot draw level without the snookers (WPBSA S3 R1(e)) */
    | { kind: 'snookersRequired'; count: number }
    /** Snooker Shootout R14: the blues potted out of the attempts */
    | { kind: 'deciderPots'; pots: number; attempts: number }
    /** The opening break */
    | { kind: 'break' }
    /** 8-ball: the group of the player */
    | { kind: 'group'; group: PoolGroup }
    /** 8-ball: the group is potted, the player plays the 8 */
    | { kind: 'onTheEight' }
    /** 8-ball: the groups are not decided yet */
    | { kind: 'openTable' }
    /** English pool: visits left (Old EPA 6) */
    | { kind: 'visits'; count: number }
    /** English pool: any ball may be hit first (Old EPA 6(C), Blackball 8.1) */
    | { kind: 'freeShot' }
    /** Rotation: the lowest ball, to be hit first */
    | { kind: 'ballOn'; number: number }
    /** Rotation: the shot may be a push out (WPA 5.4, 6.4) */
    | { kind: 'pushOutAllowed' }
    /** Two fouls in a row: the third one loses (WPA 3.13) */
    | { kind: 'twoFoulsInRow' }
    /** Bank pool, one-pocket: balls owed for fouls (WPA 12.5, 13.6) */
    | { kind: 'ballsOwed'; count: number }
    /** One-pocket: the foot pocket of the player (WPA 12.3) */
    | { kind: 'pocket'; side: 'left' | 'right' }
    /** The points that win the rack */
    | { kind: 'raceTo'; points: number };
