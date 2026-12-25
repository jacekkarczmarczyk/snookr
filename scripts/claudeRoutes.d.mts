import type { ApiPlanStep } from '../src/api/types';
import type { OfferedPot } from './claudeOffers.mjs';

/** What the page takes of the module; the rest is for the scripts */
export function planStep(pot: Pick<OfferedPot, 'ball' | 'pocket' | 'kind' | 'viaBall' | 'rails' | 'cueRails'>): ApiPlanStep;
