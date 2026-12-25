import type { ApiTurnToSpeak } from '../api/types';
import type { Locale } from '../texts/i18n';
import type { Commentator } from './commentators';

/** The voices that suit the commentators, the best first (names of the voices of Windows, Chrome, macOS) */
const VOICES: Record<Commentator['voice'], Record<Locale, RegExp[]>> = {
    male: {
        pl: [/Adam/i, /Krzysztof/i, /Marek/i, /Jacek/i],
        en: [/UK English Male/i, /George/i, /Ryan/i, /Daniel/i, /Guy/i, /David/i, /Mark/i, /Alex/i],
    },
    female: {
        pl: [/Paulina/i, /Zofia/i, /Zosia/i, /Agnieszka/i, /Ewa/i],
        en: [/UK English Female/i, /Hazel/i, /Sonia/i, /Libby/i, /Kate/i, /Serena/i, /Susan/i, /Zira/i, /Samantha/i],
    },
};

/** The voice wanted for a commentator: its language, a man's or a woman's, the name of the one chosen (null: none) */
export interface VoiceWish {
    language: Locale;
    voice: Commentator['voice'];
    chosen: string | null;
}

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

/** The voices the browser has in the language */
export function voicesOf<V extends { lang: string }>(voices: readonly V[], locale: Locale): V[] {
    return voices.filter(voice => voice.lang.toLowerCase().startsWith(locale));
}

/**
 * The voice of the commentator (SNKR-83): the one chosen when the browser has it in the language, else one that suits it,
 * else any voice of the language, null when the browser has none.
 *
 * @param taken the voice of the other commentator: another one if there is any (SNKR-173)
 */
export function commentatorVoice<V extends { name: string; lang: string }>(voices: readonly V[], { language, voice, chosen }: VoiceWish, taken: V | null = null): V | null {
    const ofLanguage = voicesOf(voices, language);
    const picked = chosen === null ? undefined : ofLanguage.find(({ name }) => name === chosen);
    if (picked) {
        return picked;
    }
    const free = ofLanguage.filter(each => each !== taken);
    for (const name of VOICES[voice][language]) {
        const suits = free.find(each => name.test(each.name));
        if (suits) {
            return suits;
        }
    }
    return free[0] ?? ofLanguage[0] ?? null;
}

/** Told how the words go, for what is drawn while they are said (SNKR-158) */
export interface WordsHeard {
    /** The voice has come to the character */
    at(character: number): void;
    /** The words are over; not told when they are silenced */
    ended(): void;
}

interface Words {
    text: string;
    /** Who speaks from where, one after another */
    turns: readonly ApiTurnToSpeak[];
    voices: readonly VoiceWish[];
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

/** The second commentator has the voice of the first when the browser has no other: a little lower or higher */
const PITCH: Record<Commentator['voice'], number> = { male: 0.8, female: 1.3 };

/** Says the words of one of the turns, then those of the next */
function say(words: Words, turn = 0, retry = true): void {
    const { at, who } = words.turns[turn];
    const utterance = new SpeechSynthesisUtterance(words.text.slice(at, words.turns[turn + 1]?.at).trimEnd());
    const wish = words.voices[who] ?? words.voices[0];
    const voices = speechSynthesis.getVoices();
    const first = commentatorVoice(voices, words.voices[0]);
    const own = wish === words.voices[0] ? first : commentatorVoice(voices, wish, first);
    utterance.lang = wish.language === 'pl' ? 'pl-PL' : 'en-GB';
    utterance.voice = own;
    if (wish !== words.voices[0] && own === first) {
        utterance.pitch = PITCH[wish.voice];
    }
    utterance.volume = words.volume;
    let started = false;
    let reckoned: ReturnType<typeof setInterval> | undefined;
    const next = (): void => {
        clearInterval(reckoned);
        if (current !== utterance) {
            return;
        }
        current = null;
        if (words.turns[turn + 1]) {
            say(words, turn + 1);
            return;
        }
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
        heard.at(at);
        // the voices of Google do not tell the words they come to: by the time, till one tells
        const since = Date.now();
        reckoned = setInterval(() => current === utterance ? heard.at(at + (Date.now() - since) / 1000 * CHARACTERS_A_SECOND) : clearInterval(reckoned), HEARD_STEP);
    };
    utterance.onboundary = ({ charIndex }) => {
        clearInterval(reckoned);
        if (current === utterance) {
            words.heard?.at(at + charIndex);
        }
    };
    // Chrome now and then ends the words at once without a sound (no start): they are said once more
    utterance.onend = () => {
        if (!started && retry && current === utterance && !waiting) {
            current = null;
            // not when the commentator was silenced in the meantime
            setTimeout(() => current === null && speaking?.words === words && say(words, turn, false), RETRY_DELAY);
            return;
        }
        next();
    };
    utterance.onerror = next;
    current = utterance;
    speaking = { words, since: turn > 0 && speaking ? speaking.since : Date.now() };
    speechSynthesis.speak(utterance);
}

/** How long to wait before the words Chrome dropped are said again (ms) */
const RETRY_DELAY = 300;

/**
 * Reads the words of the commentators aloud. The sentence being said is never cut: the new words wait for it, and of the
 * words that wait only the newest are said. Nothing where the browser cannot speak.
 *
 * @param voices of the commentators, the first one and the second one
 * @param turns who speaks from where (empty: the first one all)
 * @param volume 0 – 1
 * @param heard told when the words are said; never for those that were late
 */
export function speakCommentary(text: string, voices: readonly VoiceWish[], turns: readonly ApiTurnToSpeak[] = [], volume = 1, heard?: WordsHeard): void {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
        return;
    }
    const words = { text, voices, turns: turns.length ? turns : [{ at: 0, who: 0 }], volume, heard };
    if (speaking) {
        waiting = words;
    } else {
        say(words);
    }
}

/** Stops the commentator in the middle of a word (the sound muted) */
export function silenceCommentary(): void {
    waiting = null;
    speaking = null;
    current = null;
    if (typeof speechSynthesis !== 'undefined') {
        speechSynthesis.cancel();
    }
}
