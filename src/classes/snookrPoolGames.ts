import type { PoolBallSkin } from '../drawing';
import { BANK_POOL_FULL, BANK_POOL_SHORT, BREAK_BOX_NINE_BALL, BREAK_BOX_TEN_BALL, ENGLISH_EIGHT_BALL, EightBallRuleset, EASY_BREAK_HEYBALL, IHPA_HEYBALL, ONE_POCKET, PointsRuleset, RotationRuleset, TEN_BALL_EARLY_TEN, WEPF_EIGHT_BALL, WPA_EIGHT_BALL, WPA_NINE_BALL, WPA_TEN_BALL, straightPool } from '../rules';
import type { FrameState, PoolEnvironment, Ruleset, ShotClock } from '../rules';
import { EIGHT_BALL_RACK, ENGLISH_EIGHT_BALL_RACK, FIFTEEN_BALL_RACK, NINE_BALL_DIAMOND_RACK, NINE_BALL_RACK, ONE_ON_SPOT_NINE_BALL_RACK, TEN_BALL_RACK } from './snookrPoolTable';
import type { PoolTableSize, RackSpec } from './snookrPoolTable';
import type { SnookrBall } from './SnookrBall';

/**
 * A variant of the rules of a pool game: the rules, the rack, the look of the balls and the table it is usually
 * played on (the players may choose another one).
 */
export interface PoolVariant {
    /** The label is in the texts (variants, by "game.id") */
    id: string;
    rack: RackSpec;
    skin: PoolBallSkin;
    defaultTable: PoolTableSize;
    /** The break box is drawn on the cloth (its rules break from it) */
    breakBox?: boolean;
    /** The points A and B of heyball are drawn on the head string (its rules break from there) */
    breakEnds?: boolean;
    createRuleset(env: PoolEnvironment): Ruleset<FrameState, SnookrBall>;
    /** The shot clock when the match is played with one */
    shotClock: ShotClock;
    /** The match is played with the shot clock unless the players turn it off */
    clockByDefault?: boolean;
}

/**
 * WEPF 6j: 45 seconds a shot, one extension of 15 per frame. The WPA has a shot clock only against slow play, with
 * the limit of the tournament (3.14): here 30 seconds and one extension of 30, as in the professional events.
 */
const WEPF_CLOCK: ShotClock = { seconds: 45, extension: 15 };
const CLOCK: ShotClock = { seconds: 30, extension: 30 };
/** IHPA General Principles 14: 45 seconds, an extension of 30 once a rack */
const IHPA_CLOCK: ShotClock = { seconds: 45, extension: 30 };

/**
 * The playable pool games by id (snookrGames.ts lists them on the welcome screen), the first variant is the default.
 */
export const POOL_GAMES: Record<string, PoolVariant[]> = {
    '8ball': [
        { id: 'wpa', rack: EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new EightBallRuleset(WPA_EIGHT_BALL, env), shotClock: CLOCK },
        // WEPF 5: the 8 on the eight-ball spot
        { id: 'wepf', rack: ENGLISH_EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '7e', createRuleset: env => new EightBallRuleset(WEPF_EIGHT_BALL, env), shotClock: WEPF_CLOCK, clockByDefault: true },
        { id: 'english', rack: ENGLISH_EIGHT_BALL_RACK, skin: 'redYellow', defaultTable: '7e', createRuleset: env => new EightBallRuleset(ENGLISH_EIGHT_BALL, env), shotClock: CLOCK },
    ],
    // IHPA 4: racked as in 8-ball, the apex on the foot spot; its own table (SNKR-129)
    'heyball': [
        { id: 'easybreak', rack: EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '9h', breakEnds: true, createRuleset: env => new EightBallRuleset(EASY_BREAK_HEYBALL, env), shotClock: IHPA_CLOCK },
        { id: 'ihpa', rack: EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '9h', breakEnds: true, createRuleset: env => new EightBallRuleset(IHPA_HEYBALL, env), shotClock: IHPA_CLOCK },
    ],
    // WPA 5.2: the 1 at the apex, the 9 in the middle on the foot spot; the tournaments: the break box and the
    // three-ball rule (5.3(c), Regulation 16); some rooms: the 1 on the foot spot (SNKR-122)
    '9ball': [
        { id: 'wpa', rack: NINE_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new RotationRuleset(WPA_NINE_BALL, env), shotClock: CLOCK },
        { id: 'breakbox', rack: NINE_BALL_RACK, skin: 'numbered', defaultTable: '9', breakBox: true, createRuleset: env => new RotationRuleset(BREAK_BOX_NINE_BALL, env), shotClock: CLOCK },
        { id: 'onespot', rack: ONE_ON_SPOT_NINE_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new RotationRuleset(WPA_NINE_BALL, env), shotClock: CLOCK },
    ],
    // WPA 6.2: the 1 at the apex, the 10 in the middle
    '10ball': [
        // WPA 6.7, 6.8: the 10 pocketed early is spotted
        { id: 'wpa', rack: TEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new RotationRuleset(WPA_TEN_BALL, env), shotClock: CLOCK },
        { id: 'early', rack: TEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new RotationRuleset(TEN_BALL_EARLY_TEN, env), shotClock: CLOCK },
        { id: 'breakbox', rack: TEN_BALL_RACK, skin: 'numbered', defaultTable: '9', breakBox: true, createRuleset: env => new RotationRuleset(BREAK_BOX_TEN_BALL, env), shotClock: CLOCK },
    ],
    // WPA 12.2: fifteen balls in a triangle, no pattern; to eight balls
    'onepocket': [
        { id: 'wpa', rack: FIFTEEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new PointsRuleset(ONE_POCKET, env), shotClock: CLOCK },
    ],
    // WPA 13.2: short rack (nine balls in a diamond, to five banks) or full rack (fifteen in a triangle, to eight)
    'bank': [
        { id: 'short', rack: NINE_BALL_DIAMOND_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new PointsRuleset(BANK_POOL_SHORT, env), shotClock: CLOCK },
        { id: 'full', rack: FIFTEEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new PointsRuleset(BANK_POOL_FULL, env), shotClock: CLOCK },
    ],
    // WPA 7.2: fifteen balls, the apex on the foot spot, no order
    'straight': [
        { id: 'wpa', rack: FIFTEEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new PointsRuleset(straightPool(), env), shotClock: CLOCK },
    ],
};

export function isPoolGame(game: string): boolean {
    return game in POOL_GAMES;
}

/**
 * The variant of the game; the default one for an unknown id.
 */
export function getPoolVariant(game: string, variant: string): PoolVariant | null {
    const variants = POOL_GAMES[game];
    return variants ? variants.find(each => each.id === variant) ?? variants[0] : null;
}
