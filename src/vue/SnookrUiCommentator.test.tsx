// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { soundSettings } from '../classes/soundSettings';
import { ClaudeMessages } from '../claude/ClaudeMessages';
import { CLAUDE_API } from '../claude/claudeView';
import * as voice from '../claude/commentatorVoice';
import type { SnookrPlayerApi } from '../claude/SnookrPlayerApi';
import { SnookrUiCommentator } from './SnookrUiCommentator';

function setup() {
    const messages = new ClaudeMessages();
    const api = { commentary: () => messages.state.commentary } as unknown as SnookrPlayerApi;
    const gameState = reactive({ muted: false }) as unknown as GameState;
    const wrapper = mount(SnookrUiCommentator, { props: { gameState }, global: { provide: { [CLAUDE_API as symbol]: api } } });
    const say = async (text: string): Promise<void> => {
        messages.add({ kind: 'commentary', text }, null, 1000);
        await nextTick();
    };
    return { gameState, wrapper, say, messages };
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

    it('is turned off and on in the menu of the sound', async () => {
        const { gameState, wrapper, say } = setup();
        soundSettings.commentator = false;
        await nextTick();
        expect(silence).toHaveBeenCalledTimes(1);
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
