import type { Shot } from '../Shot';
import { isBallOnHitFirst, withoutFreeBall } from './ballOn';
import type { Turn } from './ballOn';

/** After this many misses in a row the balls are no longer put back */
export const MAX_MISSES = 3;

export type FoulOptionKind =
    /** the other player plays from the position left */
    | 'incoming'
    /** the offender plays again from the position left */
    | 'offenderAgain'
    /** miss: the balls are put back where they were before the shot and the offender plays again */
    | 'restore'
    /** the last miss of Six Reds Snooker: the other player plays the cue ball from anywhere, without a free ball */
    | 'anywhere';

export interface FoulOption {
    kind: FoulOptionKind;
    /** The turn of the next shot */
    turn: Turn;
    /** Whether the player has the cue ball in hand */
    settingCueBall: boolean;
}

/**
 * What the other player may choose after a foul.
 *
 * @param turn the turn of the shot with the foul
 * @param next the turn of the next shot played from the position left (by the other player)
 * @param settingCueBall whether the cue ball went in (ball in hand from the position left)
 * @param missCount misses in a row after which the balls were already put back
 * @param penaltyPointsRequired a player needed penalty points (snookers) before or after the shot: no miss
 * @param maxMisses misses in a row
 * @param lastMissAnywhere Six Reds Snooker (WPBSA S3 R19(a), (b)): the last of the misses is not put back, the other
 *     player may play the cue ball from anywhere instead
 */
export function getFoulOptions(turn: Turn, shotData: Shot, next: Turn, settingCueBall: boolean, missCount: number, penaltyPointsRequired = false, maxMisses = MAX_MISSES, lastMissAnywhere = false): FoulOption[] {
    // WPBSA S3 R12(f): the free ball is void when the offender is asked to play again
    const options: FoulOption[] = [
        { kind: 'incoming', turn: next, settingCueBall },
        { kind: 'offenderAgain', turn: { player: turn.player, ballOn: withoutFreeBall(next.ballOn) }, settingCueBall },
    ];

    const miss = !isBallOnHitFirst(turn.ballOn, shotData) && !penaltyPointsRequired;
    const restores = lastMissAnywhere ? maxMisses - 1 : maxMisses;
    if (miss && missCount < restores) {
        options.push({ kind: 'restore', turn, settingCueBall: false });
    } else if (miss && lastMissAnywhere && missCount === restores) {
        // WPBSA S3 R19(b)(iii): Section 3 Rule 12 (the free ball) does not apply
        options.push({ kind: 'anywhere', turn: { player: next.player, ballOn: withoutFreeBall(next.ballOn) }, settingCueBall: true });
    }

    return options;
}
