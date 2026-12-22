import type { Locale } from '../texts/i18n';

/** The male voices of the commentator, the best first (names of the voices of Windows, Chrome, macOS) */
const MALE_VOICES: Record<Locale, RegExp[]> = {
    pl: [/Adam/i, /Krzysztof/i, /Marek/i, /Jacek/i],
    en: [/UK English Male/i, /George/i, /Ryan/i, /Daniel/i, /Guy/i, /David/i, /Mark/i, /Alex/i],
};

/** The voices the browser has in the language of the page */
export function voicesOf<V extends { lang: string }>(voices: readonly V[], locale: Locale): V[] {
    return voices.filter(voice => voice.lang.toLowerCase().startsWith(locale));
}

/**
 * The voice of the commentator (SNKR-83): the one chosen when the browser has it in the language of the page, else a
 * male one of the language, else any voice of the language, null when the browser has none.
 */
export function commentatorVoice<V extends { name: string; lang: string }>(voices: readonly V[], locale: Locale, chosen: string | null = null): V | null {
    const ofLanguage = voicesOf(voices, locale);
    const picked = chosen === null ? undefined : ofLanguage.find(voice => voice.name === chosen);
    if (picked) {
        return picked;
    }
    for (const name of MALE_VOICES[locale]) {
        const voice = ofLanguage.find(each => name.test(each.name));
        if (voice) {
            return voice;
        }
    }
    return ofLanguage[0] ?? null;
}

/**
 * Reads the words of the commentator aloud in the language of the page; the words before are cut short. Nothing
 * where the browser cannot speak.
 */
export function speakCommentary(text: string, locale: Locale, chosen: string | null = null): void {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
        return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale === 'pl' ? 'pl-PL' : 'en-GB';
    utterance.voice = commentatorVoice(speechSynthesis.getVoices(), locale, chosen);
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
}

/** Stops the commentator in the middle of a word (the sound muted) */
export function silenceCommentary(): void {
    if (typeof speechSynthesis !== 'undefined') {
        speechSynthesis.cancel();
    }
}
