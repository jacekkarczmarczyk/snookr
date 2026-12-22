// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { nextTick, reactive } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { ClaudeMessages } from '../claude/ClaudeMessages';
import { CLAUDE_API, claudeView, loadLook, LOOK_STORAGE_KEY, setLook } from '../claude/claudeView';
import type { SnookrPlayerApi } from '../claude/SnookrPlayerApi';
import type { ClaudeLevelId } from '../claude/levels';
import type { ApiState } from '../claude/types';
import { SnookrUiClaudePanel } from './SnookrUiClaudePanel';

/** Text that would be markup if it were put in as HTML */
const MARKUP = '<img src="x" onerror="window.hacked = 1"><b>bold</b>';

function setup(playerLevels: [ClaudeLevelId | null, ClaudeLevelId | null] = ['club', null]) {
    const messages = new ClaudeMessages();
    const levels = reactive(playerLevels);
    const state = {
        balls: [
            { id: 0, type: 'white', number: null, x: 40, y: 110, radius: 1, potted: false },
            { id: 1, type: 'red', number: null, x: 40, y: 30, radius: 1, potted: false },
        ],
        table: { pockets: [{ id: 0, along: 'middle', across: 'top' }] },
    } as unknown as ApiState;
    const api = { panelState: () => ({ messages: messages.state, levels }), getState: () => state } as unknown as SnookrPlayerApi;
    const gameState = reactive({
        currentPlayer: 0,
        players: [{ name: 'Claude', breakValue: 0 }, { name: 'Efren', breakValue: 0 }],
    }) as unknown as GameState;
    const wrapper = mount(SnookrUiClaudePanel, {
        props: { gameState },
        global: { provide: { [CLAUDE_API as symbol]: api } },
        attachTo: document.body,
    });
    return { messages, wrapper };
}

describe('the panel of Claude', () => {
    it('shows what Claude says as text, never as HTML', async () => {
        const { messages, wrapper } = setup();
        messages.add({ kind: 'plan', text: MARKUP, plan: [{ ball: 1, pocket: 0 }] }, 0, 1000);
        messages.add({ kind: 'comment', text: MARKUP }, 1, 1000);
        messages.add({ kind: 'debug', text: MARKUP }, 0, 1000);
        await nextTick();
        // no room by the table (no canvas here): the panel opens from its button
        await wrapper.get('.snookr-ui-claude-panel__opener').trigger('click');

        const panel = wrapper.get('.snookr-ui-claude-panel');
        expect(panel.text()).toContain(MARKUP);
        expect(panel.get('.snookr-ui-claude-panel__plan-text').text()).toBe(MARKUP);
        expect(panel.get('.snookr-ui-claude-panel__comment p').text()).toBe(MARKUP);
        expect(panel.get('.snookr-ui-claude-panel__log pre').text()).toContain(MARKUP);
        expect(panel.findAll('img')).toHaveLength(0);
        expect(panel.findAll('b')).toHaveLength(0);
        expect((window as unknown as { hacked?: number }).hacked).toBeUndefined();
        wrapper.unmount();
    });

    it('switches what is shown of Claude (none, game, TV) and remembers it', async () => {
        const { wrapper } = setup();
        await wrapper.get('.snookr-ui-claude-panel__opener').trigger('click');
        const looks = wrapper.findAll('.snookr-ui-claude-panel__looks button');
        expect(looks.map(button => button.attributes('aria-checked'))).toEqual(['false', 'false', 'true']);

        await looks[0].trigger('click');
        expect(claudeView.look).toBe('none');
        expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe('none');
        expect(loadLook()).toBe('none');
        // nothing shown: only the button that opens the panel again
        expect(wrapper.find('.snookr-ui-claude-panel').exists()).toBe(false);
        expect(wrapper.find('.snookr-ui-claude-panel__opener').exists()).toBe(true);

        setLook('tv');
        localStorage.removeItem(LOOK_STORAGE_KEY);
        wrapper.unmount();
    });

    it('starts with TV when nothing valid is remembered', () => {
        expect(loadLook({ getItem: () => null })).toBe('tv');
        expect(loadLook({ getItem: () => 'cinema' })).toBe('tv');
        expect(loadLook({ getItem: () => 'game' })).toBe('game');
    });

    it('shows nothing while Claude does not play (no levels, no messages)', async () => {
        const { messages, wrapper } = setup([null, null]);
        expect(wrapper.find('.snookr-ui-claude-panel, .snookr-ui-claude-panel__opener').exists()).toBe(false);

        messages.add({ kind: 'debug', text: 'hello' }, 0, 1000);
        await nextTick();
        expect(wrapper.find('.snookr-ui-claude-panel__opener').exists()).toBe(true);
        wrapper.unmount();
    });
});
