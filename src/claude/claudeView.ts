import { reactive } from 'vue';
import type { InjectionKey } from 'vue';
import type { PlanStyle } from '../drawing';
import type { SnookrPlayerApi } from './SnookrPlayerApi';

/** The API of the player (only in the dev build), for the panel of Claude */
export const CLAUDE_API: InjectionKey<SnookrPlayerApi> = Symbol('claudeApi');

/**
 * How the panel of Claude and its plans look: none - nothing shown (the panel and the plan on the table hidden, only
 * a button to bring them back); game - as the interface of the game, with subtle marks on the table; tv - as the
 * graphics of a TV broadcast, with the marks of the pen of a commentator (SNKR-67, SNKR-69).
 */
export const CLAUDE_LOOKS = ['none', 'game', 'tv'] as const;
export type ClaudeLook = typeof CLAUDE_LOOKS[number];

export const PLAN_STYLES: Record<Exclude<ClaudeLook, 'none'>, PlanStyle> = { game: 'subtle', tv: 'telestrator' };

export const LOOK_STORAGE_KEY = 'snookr.claudeLook';

const DEFAULT_LOOK: ClaudeLook = 'tv';

function isLook(value: unknown): value is ClaudeLook {
    return CLAUDE_LOOKS.includes(value as ClaudeLook);
}

/**
 * The look remembered in localStorage, the default when not set or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadLook(storage?: Pick<Storage, 'getItem'>): ClaudeLook {
    try {
        const saved = (storage ?? localStorage).getItem(LOOK_STORAGE_KEY);
        return isLook(saved) ? saved : DEFAULT_LOOK;
    } catch {
        return DEFAULT_LOOK;
    }
}

export const VOICE_STORAGE_KEY = 'snookr.commentatorVoice';

function loadVoice(): string | null {
    try {
        return localStorage.getItem(VOICE_STORAGE_KEY);
    } catch {
        return null;
    }
}

export const claudeView = reactive({
    look: loadLook(),
    /** The plan of the player at the table drawn on it */
    showPlans: true,
    /** The name of the voice of the commentator chosen (SNKR-83); null: the default of the language */
    voice: loadVoice(),
});

/** Chooses the voice of the commentator and remembers it (null: the default of the language) */
export function setVoice(voice: string | null): void {
    claudeView.voice = voice;
    try {
        if (voice === null) {
            localStorage.removeItem(VOICE_STORAGE_KEY);
        } else {
            localStorage.setItem(VOICE_STORAGE_KEY, voice);
        }
    } catch {
        // storage not available - the voice is kept only for this page load
    }
}

/** Chooses the look and remembers it */
export function setLook(look: ClaudeLook): void {
    claudeView.look = look;
    try {
        localStorage.setItem(LOOK_STORAGE_KEY, look);
    } catch {
        // storage not available - the look is kept only for this page load
    }
}
