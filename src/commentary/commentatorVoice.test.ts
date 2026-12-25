import { afterEach, describe, expect, it, vi } from 'vitest';
import { commentatorStatus, commentatorVoice, dropWaitingCommentary, silenceCommentary, speakCommentary, voiceLabel } from './commentatorVoice';
import type { VoiceWish } from './commentatorVoice';

const man = (language: VoiceWish['language'], chosen: string | null = null): VoiceWish => ({ language, voice: 'male', chosen });
const woman = (language: VoiceWish['language'], chosen: string | null = null): VoiceWish => ({ language, voice: 'female', chosen });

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
    it('is a man’s or a woman’s in the language of the commentator', () => {
        expect(commentatorVoice(VOICES, man('pl'))?.name).toBe('Microsoft Adam - Polish (Poland)');
        expect(commentatorVoice(VOICES, man('en'))?.name).toBe('Google UK English Male');
        expect(commentatorVoice(VOICES, woman('pl'))?.name).toBe('Microsoft Paulina - Polish (Poland)');
        expect(commentatorVoice(VOICES, woman('en'))?.name).toBe('Google UK English Female');
    });

    it('is another one than that of the other commentator while there is any (SNKR-173)', () => {
        const adam = commentatorVoice(VOICES, man('pl'));
        expect(commentatorVoice(VOICES, man('pl'), adam)?.name).not.toBe(adam!.name);
        const only = [{ name: 'Google polski', lang: 'pl-PL' }];
        expect(commentatorVoice(only, woman('pl'), only[0])).toBe(only[0]);
    });

    it('is the one chosen when there is one of the language', () => {
        expect(commentatorVoice(VOICES, man('en', 'Microsoft George - English (United Kingdom)'))?.name).toBe('Microsoft George - English (United Kingdom)');
        // chosen on the English page, the Polish one speaks Polish
        expect(commentatorVoice(VOICES, man('pl', 'Microsoft George - English (United Kingdom)'))?.name).toBe('Microsoft Adam - Polish (Poland)');
    });

    it('has a short name for the choice', () => {
        expect(VOICES.map(voice => voiceLabel(voice.name))).toEqual(['Adam', 'Hazel', 'George', 'Paulina', 'Google US', 'Google UK Female', 'Google UK Male', 'Google']);
    });

    it('is any voice of the language without a male one, none without the language', () => {
        expect(commentatorVoice([{ name: 'Google polski', lang: 'pl-PL' }], man('pl'))?.name).toBe('Google polski');
        expect(commentatorVoice([{ name: 'Google US English', lang: 'en-US' }], man('pl'))).toBeNull();
    });
});

describe('the commentator speaking (SNKR-84)', () => {
    /** The speech of the browser: the utterances given, ended by the test */
    interface Spoken { text: string; pitch?: number; onstart: (() => void) | null; onend: (() => void) | null; onboundary: ((event: { charIndex: number }) => void) | null }
    const spoken: Spoken[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', class {
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        onboundary: ((event: { charIndex: number }) => void) | null = null;
        constructor(readonly text: string) {}
    });
    vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: (utterance: Spoken) => spoken.push(utterance), cancel: () => undefined });
    /** The browser said the words to the end */
    const finish = (index: number): void => {
        spoken[index].onstart?.();
        spoken[index].onend?.();
    };

    afterEach(() => {
        silenceCommentary();
        spoken.length = 0;
        vi.useRealTimers();
    });

    it('tells what is said, about how long it still takes and what waits', () => {
        vi.useFakeTimers({ now: 10_000 });
        expect(commentatorStatus()).toEqual({ speaking: null, waiting: null });
        // 27 characters: 1.9 s at 14 a second
        speakCommentary('What a pot into the middle!', [man('en')]);
        speakCommentary('The pink next.', [man('en')]);
        vi.advanceTimersByTime(500);
        expect(commentatorStatus()).toEqual({ speaking: { text: 'What a pot into the middle!', seconds: 0.5, left: 1.4 }, waiting: 'The pink next.' });
    });

    it('says only the newest words waiting, and none taken away', () => {
        speakCommentary('First.', [man('en')]);
        speakCommentary('Second, late already.', [man('en')]);
        speakCommentary('Third.', [man('en')]);
        finish(0);
        expect(spoken.map(utterance => utterance.text)).toEqual(['First.', 'Third.']);
        speakCommentary('Fourth.', [man('en')]);
        expect(dropWaitingCommentary()).toBe('Fourth.');
        finish(1);
        expect(spoken.map(utterance => utterance.text)).toEqual(['First.', 'Third.']);
        expect(commentatorStatus()).toEqual({ speaking: null, waiting: null });
    });

    it('says the words once more when the browser ends them at once without a sound, then goes on', () => {
        vi.useFakeTimers();
        speakCommentary('Dropped by Chrome.', [man('en')]);
        // the end without a start
        spoken[0].onend?.();
        expect(commentatorStatus().speaking?.text).toBe('Dropped by Chrome.');
        vi.advanceTimersByTime(300);
        expect(spoken.map(utterance => utterance.text)).toEqual(['Dropped by Chrome.', 'Dropped by Chrome.']);
        // once only: dropped again, the commentator goes on
        spoken[1].onend?.();
        vi.advanceTimersByTime(300);
        expect(spoken).toHaveLength(2);
        expect(commentatorStatus()).toEqual({ speaking: null, waiting: null });
    });

    it('does not say the dropped words again after it was silenced', () => {
        vi.useFakeTimers();
        speakCommentary('Dropped by Chrome.', [man('en')]);
        spoken[0].onend?.();
        silenceCommentary();
        vi.advanceTimersByTime(300);
        expect(spoken).toHaveLength(1);
    });

    it('tells how the words go: by the voice, or by the time when it does not tell (SNKR-158)', () => {
        vi.useFakeTimers();
        const heard: (number | 'ended')[] = [];
        const listener = { at: (character: number) => heard.push(Math.round(character)), ended: () => heard.push('ended') };
        speakCommentary('What a pot into the middle!', [man('en')], [], 1, listener);
        expect(heard).toEqual([]);
        spoken[0].onstart?.();
        vi.advanceTimersByTime(1000);
        expect(heard[0]).toBe(0);
        expect(heard.at(-1)).toBe(14);
        // the voice tells it itself: no more by the time
        spoken[0].onboundary?.({ charIndex: 16 });
        vi.advanceTimersByTime(1000);
        expect(heard.at(-1)).toBe(16);
        spoken[0].onend?.();
        expect(heard.at(-1)).toBe('ended');

        // silenced: not over, the rest would be drawn (SNKR-210)
        speakCommentary('The pink next.', [man('en')], [], 1, listener);
        spoken[1].onstart?.();
        silenceCommentary();
        spoken[1].onend?.();
        vi.advanceTimersByTime(1000);
        expect(heard.slice(-2)).toEqual(['ended', 0]);
    });

    it('two speak in turns, as one sentence that is never cut (SNKR-173)', () => {
        const heard: (number | 'ended')[] = [];
        const listener = { at: (character: number) => heard.push(character), ended: () => heard.push('ended') };
        speakCommentary('The six goes. Not today. We shall see.', [man('en'), woman('en')], [{ at: 0, who: 0 }, { at: 14, who: 1 }, { at: 25, who: 0 }], 1, listener);
        speakCommentary('Later.', [man('en')]);
        spoken[0].onstart?.();
        spoken[0].onend?.();
        expect(commentatorStatus()).toMatchObject({ speaking: { text: 'The six goes. Not today. We shall see.' }, waiting: 'Later.' });
        spoken[1].onstart?.();
        spoken[1].onboundary?.({ charIndex: 4 });
        spoken[1].onend?.();
        finish(2);
        expect(spoken.map(({ text }) => text)).toEqual(['The six goes.', 'Not today.', 'We shall see.', 'Later.']);
        // the places in all the words, and the end once
        expect(heard).toEqual([0, 14, 18, 25, 'ended']);
        // no voices in the browser of the test: the second one speaks higher
        expect(spoken.map(({ pitch }) => pitch)).toEqual([undefined, 1.3, undefined, undefined]);
    });

    it('goes on with the end of the words it is told late (the newer words do not wait for ever)', () => {
        speakCommentary('First.', [man('en')]);
        speakCommentary('Second.', [man('en')]);
        // the end of first comes, the second is said; a stray end of the first changes nothing
        finish(0);
        spoken[0].onend?.();
        expect(commentatorStatus().speaking?.text).toBe('Second.');
    });
});
