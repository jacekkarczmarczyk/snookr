import { reactive } from 'vue';
import type { InjectionKey } from 'vue';
import type { PlanStyle } from '../drawing';
import type { SnookrPlayerApi } from './SnookrPlayerApi';

/** The API of the player (only in the dev build), for the panel of Claude */
export const CLAUDE_API: InjectionKey<SnookrPlayerApi> = Symbol('claudeApi');

/**
 * How the panel of Claude and its plans look: game - as the interface of the game, with subtle marks on the table;
 * tv - as the graphics of a TV broadcast, with the marks of the pen of a commentator (chosen in SNKR-67, the choice
 * in the settings comes with SNKR-69).
 */
export type ClaudeLook = 'game' | 'tv';

export const PLAN_STYLES: Record<ClaudeLook, PlanStyle> = { game: 'subtle', tv: 'telestrator' };

export const claudeView = reactive({
    look: 'tv' as ClaudeLook,
    /** The plan of the player at the table drawn on it */
    showPlans: true,
});
