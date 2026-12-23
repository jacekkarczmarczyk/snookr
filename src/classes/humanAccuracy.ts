/**
 * How exact the hand of a human player is (SNKR-36, SNKR-85), chosen in the start dialog as the level of Claude is:
 * a stroke of the mouse that does not go straight up the screen moves the point where the tip meets the cue ball to
 * the side (side spin, less power), the more the weaker the level; the ghost ball of a weaker player is blurred.
 * No level: the stroke is exact, as it always was.
 */
export type HumanAccuracy = 'pro' | 'club' | 'amateur';

export const HUMAN_ACCURACIES: readonly HumanAccuracy[] = ['pro', 'club', 'amateur'];

export function isHumanAccuracy(value: unknown): value is HumanAccuracy {
    return HUMAN_ACCURACIES.includes(value as HumanAccuracy);
}

/**
 * How far the tip goes to the side (in the units of the spin, 1: the most off the centre the cue may hit) for a stroke
 * going 1 to the side per 1 forward (45°), at half the power: a stroke 5° off (0.087) moves it 0.05 at pro, 0.1 at club, 0.17 at amateur.
 */
const SIDE_PER_DEVIATION: Record<HumanAccuracy, number> = { pro: 0.6, club: 1.2, amateur: 2 };

/** A hard shot is harder to keep straight: the same crooked stroke moves the tip half as far without power, 1.5 × at full */
const SHIFT_BY_POWER = (power: number): number => 0.5 + Math.max(0, Math.min(1, power));

/** The most the tip goes to the side by a crooked stroke */
const MAX_SHIFT = 0.8;

/** The power lost by a tip off the point aimed at: 1 − LOSS · shift² (a shift of 0.5: 7.5 % less) */
const POWER_LOSS = 0.3;

/** How blurred the ghost ball is (ball radii over its edge) */
const GHOST_BLUR: Record<HumanAccuracy, number> = { pro: 0.025, club: 0.05, amateur: 0.09 };

/** How blurred the dot of the spin on the board is (px); the most any player has is the amateur's */
export const SPIN_DOT_BLUR: Readonly<Record<HumanAccuracy, number>> = { pro: 1.2, club: 2.8, amateur: 4.8 };

/** What a crooked stroke does to the shot: the spin the tip really gives, how much of the power is left */
export interface StrokeMiss {
    forward: number;
    side: number;
    powerFactor: number;
}

/**
 * The shot of a human with a stroke this crooked.
 *
 * @param deviation the move of the mouse to the right (+) or left (−) per the move forward at the end of the stroke
 * @param forward the top (+) / bottom (−) spin aimed at
 * @param side the right (+) / left (−) spin aimed at
 * @param accuracy the level; none: exact
 * @param power of the shot, 0 … 1 of the strongest
 */
export function strokeMiss(deviation: number, forward: number, side: number, accuracy: HumanAccuracy | undefined, power: number): StrokeMiss {
    if (!accuracy || !Number.isFinite(deviation)) {
        return { forward, side, powerFactor: 1 };
    }
    const shift = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, deviation * SIDE_PER_DEVIATION[accuracy] * SHIFT_BY_POWER(power)));
    let hitSide = side + shift;
    let hitForward = forward;
    // the tip stays on the cue ball (the spin within the unit circle)
    const length = Math.hypot(hitForward, hitSide);
    if (length > 1) {
        hitSide /= length;
        hitForward /= length;
    }
    return { forward: hitForward, side: hitSide, powerFactor: 1 - POWER_LOSS * shift * shift };
}

/** How blurred the ghost ball of the player is (ball radii), 0: sharp */
export function ghostBlur(accuracy: HumanAccuracy | undefined): number {
    return accuracy ? GHOST_BLUR[accuracy] : 0;
}

/** How blurred the dot of the spin on the board is (px), 0: sharp */
export function spinDotBlur(accuracy: HumanAccuracy | undefined): number {
    return accuracy ? SPIN_DOT_BLUR[accuracy] : 0;
}
