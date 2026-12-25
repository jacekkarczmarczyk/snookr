import type { ApiPlanStep } from '../src/api/types';
import type { OfferedPot } from './claudeOffers.mjs';

/* What the page takes of the module; the rest is for the scripts */

/** How far the friction of the balls throws the object ball (degrees), to the side the cue ball goes on to */
export function throwOf(cut: number, power: number, way: number, maxShotPower: number): number;
export function planStep(pot: Pick<OfferedPot, 'ball' | 'pocket' | 'kind' | 'viaBall' | 'rails' | 'cueRails'>): ApiPlanStep;
