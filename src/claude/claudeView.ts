import { reactive } from 'vue';
import type { InjectionKey } from 'vue';
import type { SnookrPlayerApi } from './SnookrPlayerApi';

/** The API of the player, for the interface; not provided when Claude cannot be connected with the page (findConnection) */
export const CLAUDE_API: InjectionKey<SnookrPlayerApi> = Symbol('claudeApi');

export const VOICE_STORAGE_KEY = 'snookr.commentatorVoice';

function loadVoice(): string | null {
    try {
        return localStorage.getItem(VOICE_STORAGE_KEY);
    } catch {
        return null;
    }
}

export const claudeView = reactive({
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
