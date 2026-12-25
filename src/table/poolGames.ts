import type { PoolBallSkin } from '../drawing';
import { BANK_POOL_FULL, BANK_POOL_SHORT, BLACKBALL, ENGLISH_EIGHT_BALL, EightBallRuleset, EASY_BREAK_HEYBALL, IHPA_HEYBALL, nineBall, ONE_POCKET, PointsRuleset, RotationRuleset, TEN_BALL_EARLY_TEN, WEPF_EIGHT_BALL, WPA_EIGHT_BALL, WPA_TEN_BALL, straightPool } from '../rules';
import type { FrameState, PoolEnvironment, Ruleset, ShotClock } from '../rules';
import { EIGHT_BALL_RACK, ENGLISH_EIGHT_BALL_RACK, FIFTEEN_BALL_RACK, NINE_BALL_DIAMOND_RACK, NINE_BALL_RACK, ONE_ON_SPOT_NINE_BALL_RACK, TEN_BALL_RACK } from './poolTable';
import type { PoolTableSize, RackSpec } from './poolTable';
import type { TableBall } from '../physics/TableBall';

/** The rules of 9-ball chosen one by one (SNKR-122) */
export interface NineBallChoice {
    breakBox: boolean;
    /** Three balls pocketed or over the head string on the break */
    threeBalls: boolean;
    /** The 1 on the foot spot instead of the 9 */
    oneOnSpot: boolean;
}

/**
 * A variant of the rules of a pool game: the rules, the rack, the look of the balls and the table it is usually
 * played on (the players may choose another one).
 */
export interface PoolVariant {
    /** The label is in the texts (variants, by "game.id"), except for the variants made of choices (nineBall) */
    id: string;
    rack: RackSpec;
    skin: PoolBallSkin;
    defaultTable: PoolTableSize;
    /** The break box is drawn on the cloth (its rules break from it) */
    breakBox?: boolean;
    /** The points A and B of heyball are drawn on the head string (its rules break from there) */
    breakEnds?: boolean;
    /** 9-ball: the choices the variant is made of */
    nineBall?: NineBallChoice;
    createRuleset(env: PoolEnvironment): Ruleset<FrameState, TableBall>;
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
 * 9-ball with the choices given. WPA 5.2: the 1 at the apex, the 9 in the middle on the foot spot (so the World Nineball
 * Tour, Event Rules 2026, 3); some rooms: the 1 on the foot spot.
 */
function nineBallVariant(id: string, breakBox: boolean, threeBalls: boolean, oneOnSpot: boolean): PoolVariant {
    return {
        id,
        rack: oneOnSpot ? ONE_ON_SPOT_NINE_BALL_RACK : NINE_BALL_RACK,
        skin: 'numbered',
        defaultTable: '9',
        breakBox,
        nineBall: { breakBox, threeBalls, oneOnSpot },
        createRuleset: env => new RotationRuleset(nineBall({ breakBox, threeBalls }), env),
        shotClock: CLOCK,
    };
}

/**
 * The playable pool games by id (disciplines.ts lists them on the welcome screen), the first variant is the default.
 */
export const POOL_GAMES: Record<string, PoolVariant[]> = {
    '8ball': [
        { id: 'wpa', rack: EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new EightBallRuleset(WPA_EIGHT_BALL, env), shotClock: CLOCK },
        // WEPF 5: the 8 on the eight-ball spot
        { id: 'wepf', rack: ENGLISH_EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '7e', createRuleset: env => new EightBallRuleset(WEPF_EIGHT_BALL, env), shotClock: WEPF_CLOCK, clockByDefault: true },
        // WPA 8.2, 8.4: two solid colours, the black on the foot spot
        { id: 'blackball', rack: ENGLISH_EIGHT_BALL_RACK, skin: 'redYellow', defaultTable: '7e', createRuleset: env => new EightBallRuleset(BLACKBALL, env), shotClock: CLOCK },
        { id: 'english', rack: ENGLISH_EIGHT_BALL_RACK, skin: 'redYellow', defaultTable: '7e', createRuleset: env => new EightBallRuleset(ENGLISH_EIGHT_BALL, env), shotClock: CLOCK },
    ],
    // IHPA 4: racked as in 8-ball, the apex on the foot spot; its own table (SNKR-129)
    'heyball': [
        { id: 'easybreak', rack: EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '9h', breakEnds: true, createRuleset: env => new EightBallRuleset(EASY_BREAK_HEYBALL, env), shotClock: IHPA_CLOCK },
        { id: 'ihpa', rack: EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '9h', breakEnds: true, createRuleset: env => new EightBallRuleset(IHPA_HEYBALL, env), shotClock: IHPA_CLOCK },
    ],
    // every set of the choices (the break box, the three-ball rule, the 1 on the spot); by default as the World Nineball Tour:
    // the box, no three-ball rule, the 9 on the spot
    '9ball': [
        nineBallVariant('box', true, false, false),
        nineBallVariant('breakbox', true, true, false),
        nineBallVariant('threeballs', false, true, false),
        nineBallVariant('kitchen', false, false, false),
        nineBallVariant('box-onespot', true, false, true),
        nineBallVariant('breakbox-onespot', true, true, true),
        nineBallVariant('threeballs-onespot', false, true, true),
        nineBallVariant('onespot', false, false, true),
        // as 'kitchen', of the addresses and the records from before the choices
        nineBallVariant('wpa', false, false, false),
    ],
    // WPA 6.2: the 1 at the apex, the 10 in the middle
    '10ball': [
        // WPA 6.7, 6.8: the 10 pocketed early is spotted
        { id: 'wpa', rack: TEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new RotationRuleset(WPA_TEN_BALL, env), shotClock: CLOCK },
        { id: 'early', rack: TEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new RotationRuleset(TEN_BALL_EARLY_TEN, env), shotClock: CLOCK },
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
 * The id of the variant of 9-ball with the choices.
 */
export function nineBallRules(choice: NineBallChoice): string {
    return POOL_GAMES['9ball'].find(({ nineBall: each }) => each!.breakBox === choice.breakBox && each!.threeBalls === choice.threeBalls && each!.oneOnSpot === choice.oneOnSpot)!.id;
}

/**
 * The variant of the game; the default one for an unknown id.
 */
export function getPoolVariant(game: string, variant: string): PoolVariant | null {
    const variants = POOL_GAMES[game];
    return variants ? variants.find(each => each.id === variant) ?? variants[0] : null;
}
