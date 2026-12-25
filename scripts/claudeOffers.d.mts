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
    /** With the cue ball in hand: where to put it, the spin (none: in the middle) and the ball the cue ball stops for */
    place?: XY;
    spin?: { forward: number; side: number };
    next?: number;
    /** A straight pot (degrees) */
    cut?: number;
    difficulty?: number;
    /** Another way than straight: combo, carom, kiss, bank, kick and their mixes */
    kind?: string;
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
    choice: OfferedPot | null;
    /** The choice wins the frame and there is nothing to think about */
    last: boolean;
    hit: OfferedHit | null;
    considered: { aimAt: XY; power: number; spin?: { forward: number; side: number }; cueBallAt?: XY }[];
}

export function bestPlaces(pots: OfferedPot[]): OfferedPot[];
export function offersOf(state: ApiState, player: number): Offers;
