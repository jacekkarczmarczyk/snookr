// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import type { GameState } from '../match/gameState';
import { soundSettings } from '../sound/soundSettings';
import { ClaudeMessages } from '../claude/ClaudeMessages';
import { CLAUDE_API } from '../claude/claudeView';
import * as voice from '../commentary/commentatorVoice';
import type { PlayerApi } from '../claude/PlayerApi';
import { commentatorChoices } from '../commentary/commentatorSettings';
import { CommentatorVoice } from './CommentatorVoice';

function setup() {
    const messages = new ClaudeMessages();
    const silenced = vi.fn();
    const api = { commentary: () => messages.state.commentary, commentarySilenced: silenced } as unknown as PlayerApi;
    const gameState = reactive({ muted: false }) as unknown as GameState;
    const wrapper = mount(CommentatorVoice, { props: { gameState }, global: { provide: { [CLAUDE_API as symbol]: api } } });
    const say = async (text: string): Promise<void> => {
        messages.add({ kind: 'commentary', text }, null, 1000);
        await nextTick();
    };
    return { gameState, wrapper, say, messages, silenced };
}

describe('the commentator of the match', () => {
    const speak = vi.spyOn(voice, 'speakCommentary').mockImplementation(() => undefined);
    const silence = vi.spyOn(voice, 'silenceCommentary').mockImplementation(() => undefined);
    beforeEach(() => {
        speak.mockClear();
        silence.mockClear();
        soundSettings.commentator = true;
        soundSettings.commentatorVolume = 0.5;
    });
    afterEach(() => {
        soundSettings.commentator = true;
    });

    it('is heard and not seen; what the players say is not read', async () => {
        const { wrapper, say, messages } = setup();
        await say('What a shot!');
        expect(speak).toHaveBeenCalledTimes(1);
        expect(speak.mock.calls[0][0]).toBe('What a shot!');
        messages.add({ kind: 'comment', text: 'not bad' }, 0, 1000);
        await nextTick();
        expect(speak).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toBe('');
        wrapper.unmount();
    });

    it('speaks in the language and the voice of the commentators whose words they are (SNKR-172, SNKR-173)', async () => {
        const { wrapper, messages } = setup();
        const voicesOf = async (by?: string[]) => {
            messages.add({ kind: 'commentary', text: 'So.', by }, null, 1000);
            await nextTick();
            return speak.mock.calls.at(-1)![1].map(({ language, voice: kind, chosen }) => [language, kind, chosen]);
        };
        try {
            commentatorChoices.first = { id: 'wagstaff', voice: 'George' };
            expect(await voicesOf(['wagstaff', 'baulk'])).toEqual([['en', 'male', 'George'], ['en', 'female', null]]);
            // a record of somebody else, and one that does not know
            expect(await voicesOf(['kredowska'])).toEqual([['pl', 'female', null]]);
            expect(new Set((await voicesOf([])).map(([language]) => language)).size).toBe(1);
        } finally {
            commentatorChoices.first = { id: null, voice: null };
            wrapper.unmount();
        }
    });

    it('is turned off and on in the menu of the sound', async () => {
        const { gameState, wrapper, say, silenced } = setup();
        soundSettings.commentator = false;
        await nextTick();
        expect(silence).toHaveBeenCalledTimes(1);
        // its drawing goes too (SNKR-210)
        expect(silenced).toHaveBeenCalledTimes(1);
        await say('one');
        soundSettings.commentator = true;
        gameState.muted = true;
        await say('two');
        expect(speak).not.toHaveBeenCalled();
        gameState.muted = false;
        await say('three');
        expect(speak).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });
});
