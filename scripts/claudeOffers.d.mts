import type { ApiState, XY } from '../src/api/types';

/** A pot straight or by another way (claudeShots.mjs, claudeRoutes.mjs) */
export interface OfferedPot {
    ball: number;
    /** Pool: the number of the ball */
    number: number | null;
    /** Snooker: the colour with the id (red#5) */
    name?: string;
    pocket: number;
    pocketName: string;
    aim: XY;
    power: number;
    /** With the cue ball in hand: where to put it, and the ball the cue ball stops for */
    place?: XY;
    next?: number;
    /** None: in the middle of the cue ball */
    spin?: { forward: number; side: number };
    /** A straight pot (degrees) */
    cut?: number;
    difficulty?: number;
    /** Another way than straight: combo, carom, kiss, bank, kick and their mixes; hanger: the ball stays by the pocket */
    kind?: string;
    /** 8-ball: better on a called safety, the pot leaves no next ball and the opponent snookered */
    onSafety?: boolean;
    /** Of a hanger: the number of the ball of the opponent that goes in */
    gone?: number;
    /** The ball hit first: its number, its id */
    via?: number;
    viaBall?: number;
    rails?: number[];
    cueRails?: number[];
    /** 0 – 1 for the hand of the player */
    chance?: number;
    wins?: boolean;
}

/** A legal hit without a pot */
export interface OfferedHit {
    ball: number;
    number: number | null;
    name?: string;
    aim: XY;
    power: number;
    cushions: number;
}

export interface Offers {
    pots: OfferedPot[];
    routes: OfferedPot[];
    /** 8-ball: the ball of the opponent that hangs goes in, the own one stays in its place; the visit ends (none: not there) */
    hangers?: OfferedPot[];
    choice: OfferedPot | null;
    /** The choice wins the frame and there is nothing to think about */
    last: boolean;
    hit: OfferedHit | null;
    considered: { aimAt: XY; power: number; spin?: { forward: number; side: number }; cueBallAt?: XY }[];
}

export function bestPlaces(pots: OfferedPot[]): OfferedPot[];
export function offersOf(state: ApiState, player: number): Offers;
