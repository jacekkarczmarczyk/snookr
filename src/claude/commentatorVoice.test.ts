import { afterEach, describe, expect, it, vi } from 'vitest';
import { commentatorStatus, commentatorVoice, dropWaitingCommentary, silenceCommentary, speakCommentary, voiceLabel } from './commentatorVoice';

/** The voices of Chrome on Windows, as one of the users has them */
const VOICES = [
    { name: 'Microsoft Adam - Polish (Poland)', lang: 'pl-PL' },
    { name: 'Microsoft Hazel - English (United Kingdom)', lang: 'en-GB' },
    { name: 'Microsoft George - English (United Kingdom)', lang: 'en-GB' },
    { name: 'Microsoft Paulina - Polish (Poland)', lang: 'pl-PL' },
    { name: 'Google US English', lang: 'en-US' },
    { name: 'Google UK English Female', lang: 'en-GB' },
    { name: 'Google UK English Male', lang: 'en-GB' },
    { name: 'Google polski', lang: 'pl-PL' },
];

describe('the voice of the commentator', () => {
    it('is a male one in the language of the page', () => {
        expect(commentatorVoice(VOICES, 'pl')?.name).toBe('Microsoft Adam - Polish (Poland)');
        expect(commentatorVoice(VOICES, 'en')?.name).toBe('Google UK English Male');
    });

    it('is the one chosen when there is one of the language', () => {
        expect(commentatorVoice(VOICES, 'en', 'Microsoft George - English (United Kingdom)')?.name).toBe('Microsoft George - English (United Kingdom)');
        // chosen on the English page, the Polish one speaks Polish
        expect(commentatorVoice(VOICES, 'pl', 'Microsoft George - English (United Kingdom)')?.name).toBe('Microsoft Adam - Polish (Poland)');
    });

    it('has a short name for the choice', () => {
        expect(VOICES.map(voice => voiceLabel(voice.name))).toEqual(['Adam', 'Hazel', 'George', 'Paulina', 'Google US', 'Google UK Female', 'Google UK Male', 'Google']);
    });

    it('is any voice of the language without a male one, none without the language', () => {
        expect(commentatorVoice([{ name: 'Google polski', lang: 'pl-PL' }], 'pl')?.name).toBe('Google polski');
        expect(commentatorVoice([{ name: 'Google US English', lang: 'en-US' }], 'pl')).toBeNull();
    });
});

describe('the commentator speaking (SNKR-84)', () => {
    /** The speech of the browser: the utterances given, ended by the test */
    const spoken: { text: string; onend: (() => void) | null }[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', class {
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(readonly text: string) {}
    });
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: (utterance: { text: string; onend: (() => void) | null }) => spoken.push(utterance), cancel: () => undefined });

    afterEach(() => {
        silenceCommentary();
        spoken.length = 0;
        vi.useRealTimers();
    });

    it('tells what is said, about how long it still takes and what waits', () => {
        vi.useFakeTimers({ now: 10_000 });
        expect(commentatorStatus()).toEqual({ speaking: null, waiting: null });
        // 27 characters: 1.9 s at 14 a second
        speakCommentary('What a pot into the middle!', 'en');
        speakCommentary('The pink next.', 'en');
        vi.advanceTimersByTime(500);
        expect(commentatorStatus()).toEqual({ speaking: { text: 'What a pot into the middle!', seconds: 0.5, left: 1.4 }, waiting: 'The pink next.' });
    });

    it('says only the newest words waiting, and none taken away', () => {
        speakCommentary('First.', 'en');
        speakCommentary('Second, late already.', 'en');
        speakCommentary('Third.', 'en');
        spoken[0].onend?.();
        expect(spoken.map(utterance => utterance.text)).toEqual(['First.', 'Third.']);
        speakCommentary('Fourth.', 'en');
        expect(dropWaitingCommentary()).toBe('Fourth.');
        spoken[1].onend?.();
        expect(spoken.map(utterance => utterance.text)).toEqual(['First.', 'Third.']);
        expect(commentatorStatus()).toEqual({ speaking: null, waiting: null });
    });
});
