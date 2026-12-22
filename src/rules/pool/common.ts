import type { Ball } from '../ball';
import type { ChoiceOption } from '../messages';
import type { CueBallZone, FrameState, ShotChoice } from '../Ruleset';
import type { Shot } from '../Shot';

/**
 * What the pool games share in their state: the cue ball in hand, in the zone.
 */
interface PoolState extends FrameState {
    readonly inHand: CueBallZone | null;
}

/**
 * The next shot in the state; the player has the cue ball in hand when the state says so. Without balls to spot
 * (never), the choice fits the rules of any ball.
 */
export function choice<S extends PoolState>(state: S, option?: ChoiceOption): ShotChoice<S, never> {
    return { option, state, cueBallInHand: state.inHand !== null };
}

/**
 * The balls racked again, the player of the state breaks.
 */
export function rerack<S extends PoolState>(state: S): ShotChoice<S, never> {
    return { ...choice(state, { kind: 'rerack', breaker: state.player }), rerack: true };
}

/**
 * The pair of values of the players with the value of the player changed.
 */
export function withValue<T>(values: readonly [T, T], player: number, value: T): [T, T] {
    const result: [T, T] = [values[0], values[1]];
    result[player] = value;
    return result;
}

/**
 * The object balls potted, in the order they dropped (balls potted without a pot event, e.g. in the tests, after
 * the others).
 */
export function pottedObjectBalls<B extends Ball>(shotData: Shot<B>, cueBall: Ball): B[] {
    const potted = shotData.getLog().getPotted().filter(ball => ball !== cueBall);
    shotData.getBallsPotted().forEach(ball => {
        if (ball !== cueBall && !potted.includes(ball)) {
            potted.push(ball);
        }
    });
    return potted;
}

export function isCueBallPotted(shotData: Shot, cueBall: Ball): boolean {
    return shotData.getBallsPotted().includes(cueBall);
}
