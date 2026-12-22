import type { PoolBallSkin } from './snookrBallPainter';
import { ENGLISH_EIGHT_BALL, SnookrEightBallRuleset, WEPF_EIGHT_BALL, WPA_EIGHT_BALL } from './SnookrEightBallRuleset';
import { BANK_POOL_FULL, BANK_POOL_SHORT, ONE_POCKET, SnookrPointsRuleset, straightPool } from './SnookrPointsRuleset';
import type { PoolEnvironment } from './snookrPool';
import { EIGHT_BALL_RACK, ENGLISH_EIGHT_BALL_RACK, FIFTEEN_BALL_RACK, NINE_BALL_DIAMOND_RACK, NINE_BALL_RACK, TEN_BALL_RACK } from './snookrPoolTable';
import { SnookrRotationRuleset, TEN_BALL_EARLY_TEN, WPA_NINE_BALL, WPA_TEN_BALL } from './SnookrRotationRuleset';
import type { PoolTableSize, RackSpec } from './snookrPoolTable';
import type { FrameState, ShotClock, SnookrRuleset } from './SnookrRuleset';

/**
 * A variant of the rules of a pool game: the rules, the rack, the look of the balls and the table it is usually
 * played on (the players may choose another one).
 */
export interface PoolVariant {
    id: string;
    label: string;
    rack: RackSpec;
    skin: PoolBallSkin;
    defaultTable: PoolTableSize;
    createRuleset(env: PoolEnvironment): SnookrRuleset<FrameState>;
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

/**
 * The playable pool games by id (snookrGames.ts lists them on the welcome screen), the first variant is the default.
 */
export const POOL_GAMES: Record<string, PoolVariant[]> = {
    '8ball': [
        { id: 'wpa', label: 'WPA', rack: EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrEightBallRuleset(WPA_EIGHT_BALL, env), shotClock: CLOCK },
        // WEPF 5: the 8 on the eight-ball spot
        { id: 'wepf', label: 'International', rack: ENGLISH_EIGHT_BALL_RACK, skin: 'numbered', defaultTable: '7e', createRuleset: env => new SnookrEightBallRuleset(WEPF_EIGHT_BALL, env), shotClock: WEPF_CLOCK, clockByDefault: true },
        { id: 'english', label: 'English', rack: ENGLISH_EIGHT_BALL_RACK, skin: 'redYellow', defaultTable: '7e', createRuleset: env => new SnookrEightBallRuleset(ENGLISH_EIGHT_BALL, env), shotClock: CLOCK },
    ],
    // WPA 5.2: the 1 at the apex, the 9 in the middle
    '9ball': [
        { id: 'wpa', label: 'WPA', rack: NINE_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrRotationRuleset(WPA_NINE_BALL, env), shotClock: CLOCK },
    ],
    // WPA 6.2: the 1 at the apex, the 10 in the middle
    '10ball': [
        // WPA 6.7, 6.8: the 10 pocketed early is spotted
        { id: 'wpa', label: 'WPA · no early ten', rack: TEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrRotationRuleset(WPA_TEN_BALL, env), shotClock: CLOCK },
        { id: 'early', label: 'Early ten', rack: TEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrRotationRuleset(TEN_BALL_EARLY_TEN, env), shotClock: CLOCK },
    ],
    // WPA 12.2: fifteen balls in a triangle, no pattern; to eight balls
    'onepocket': [
        { id: 'wpa', label: 'WPA', rack: FIFTEEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrPointsRuleset(ONE_POCKET, env), shotClock: CLOCK },
    ],
    // WPA 13.2: short rack (nine balls in a diamond, to five banks) or full rack (fifteen in a triangle, to eight)
    'bank': [
        { id: 'short', label: '9 bil · do 5', rack: NINE_BALL_DIAMOND_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrPointsRuleset(BANK_POOL_SHORT, env), shotClock: CLOCK },
        { id: 'full', label: '15 bil · do 8', rack: FIFTEEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrPointsRuleset(BANK_POOL_FULL, env), shotClock: CLOCK },
    ],
    // WPA 7.2: fifteen balls, the apex on the foot spot, no order
    'straight': [
        { id: 'wpa', label: 'WPA', rack: FIFTEEN_BALL_RACK, skin: 'numbered', defaultTable: '9', createRuleset: env => new SnookrPointsRuleset(straightPool(), env), shotClock: CLOCK },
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
