import { describe, expect, it } from 'vitest';
import { commentatorVoice, voiceLabel } from './commentatorVoice';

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
