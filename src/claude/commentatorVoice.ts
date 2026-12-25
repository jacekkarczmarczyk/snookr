import type { Locale } from '../texts/i18n';

/** The male voices of the commentator, the best first (names of the voices of Windows, Chrome, macOS) */
const MALE_VOICES: Record<Locale, RegExp[]> = {
    pl: [/Adam/i, /Krzysztof/i, /Marek/i, /Jacek/i],
    en: [/UK English Male/i, /George/i, /Ryan/i, /Daniel/i, /Guy/i, /David/i, /Mark/i, /Alex/i],
};

/**
 * A short name of a voice for the choice: "Microsoft George - English (United Kingdom)" is George, "Google UK English
 * Male" is Google UK Male, "Google polski" is Google.
 */
export function voiceLabel(name: string): string {
    const microsoft = /^Microsoft (\S+)/.exec(name);
    if (microsoft) {
        return microsoft[1];
    }
    const short = name.replace(/\b(English|polski|Polish)\b/gi, '').replace(/\s+/g, ' ').trim();
    return short || name;
}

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

/** Told how the words go, for what is drawn while they are said (SNKR-158) */
export interface WordsHeard {
    /** The voice has come to the character */
    at(character: number): void;
    /** The words are over, or silenced */
    ended(): void;
}

interface Words {
    text: string;
    locale: Locale;
    chosen: string | null;
    volume: number;
    heard?: WordsHeard;
}

/** How often the place in the words is reckoned for a voice that does not tell it (ms) */
const HEARD_STEP = 100;

/** Said now (since when), and the words waiting for it (only the newest: the older ones are late already) */
let speaking: { words: Words; since: number } | null = null;
let waiting: Words | null = null;

/** About how many characters the voices say in a second (Chrome, the rate 1), for the time left of the sentence */
const CHARACTERS_A_SECOND = 14;

export interface CommentatorStatus {
    /** The sentence said now: how long it is said and about how long it still takes (s) */
    speaking: { text: string; seconds: number; left: number } | null;
    /** The words waiting for it: the next words of the commentator take their place */
    waiting: string | null;
}

/** What the commentator says now and what waits (SNKR-84): the commentator keeps up with the game by it */
export function commentatorStatus(now = Date.now()): CommentatorStatus {
    const round = (seconds: number): number => Math.round(seconds * 10) / 10;
    const seconds = speaking ? (now - speaking.since) / 1000 : 0;
    return {
        speaking: speaking && {
            text: speaking.words.text,
            seconds: round(seconds),
            left: round(Math.max(0, speaking.words.text.length / CHARACTERS_A_SECOND - seconds)),
        },
        waiting: waiting?.text ?? null,
    };
}

/** Takes away the words waiting (late already), the sentence said now ends; what was taken away */
export function dropWaitingCommentary(): string | null {
    const dropped = waiting?.text ?? null;
    waiting = null;
    return dropped;
}

/**
 * The words being said: kept, because Chrome drops the events of an utterance it has collected, and then the
 * commentator would wait for its end for ever.
 */
let current: SpeechSynthesisUtterance | null = null;

function say(words: Words, retry = true): void {
    const utterance = new SpeechSynthesisUtterance(words.text);
    utterance.lang = words.locale === 'pl' ? 'pl-PL' : 'en-GB';
    utterance.voice = commentatorVoice(speechSynthesis.getVoices(), words.locale, words.chosen);
    utterance.volume = words.volume;
    let started = false;
    let reckoned: ReturnType<typeof setInterval> | undefined;
    const next = (): void => {
        clearInterval(reckoned);
        if (current !== utterance) {
            return;
        }
        current = null;
        speaking = null;
        words.heard?.ended();
        const then = waiting;
        waiting = null;
        if (then) {
            say(then);
        }
    };
    utterance.onstart = () => {
        started = true;
        const { heard } = words;
        if (!heard) {
            return;
        }
        heard.at(0);
        // the voices of Google do not tell the words they come to: by the time, till one tells
        const since = Date.now();
        reckoned = setInterval(() => current === utterance ? heard.at((Date.now() - since) / 1000 * CHARACTERS_A_SECOND) : clearInterval(reckoned), HEARD_STEP);
    };
    utterance.onboundary = ({ charIndex }) => {
        clearInterval(reckoned);
        if (current === utterance) {
            words.heard?.at(charIndex);
        }
    };
    // Chrome now and then ends the words at once without a sound (no start): they are said once more
    utterance.onend = () => {
        if (!started && retry && current === utterance && !waiting) {
            current = null;
            // not when the commentator was silenced in the meantime
            setTimeout(() => current === null && speaking?.words === words && say(words, false), RETRY_DELAY);
            return;
        }
        next();
    };
    utterance.onerror = next;
    current = utterance;
    speaking = { words, since: Date.now() };
    speechSynthesis.speak(utterance);
}

/** How long to wait before the words Chrome dropped are said again (ms) */
const RETRY_DELAY = 300;

/**
 * Reads the words of the commentator aloud in the language of the page. The sentence being said is never cut:
 * the new words wait for it, and of the words that wait only the newest are said. Nothing where the browser cannot
 * speak.
 *
 * @param volume 0 – 1
 * @param heard told when the words are said; never for those that were late
 */
export function speakCommentary(text: string, locale: Locale, chosen: string | null = null, volume = 1, heard?: WordsHeard): void {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
        return;
    }
    const words = { text, locale, chosen, volume, heard };
    if (speaking) {
        waiting = words;
    } else {
        say(words);
    }
}

/** Stops the commentator in the middle of a word (the sound muted) */
export function silenceCommentary(): void {
    const silenced = speaking?.words;
    waiting = null;
    speaking = null;
    current = null;
    silenced?.heard?.ended();
    if (typeof speechSynthesis !== 'undefined') {
        speechSynthesis.cancel();
    }
}
