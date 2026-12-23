// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { HUMAN } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { texts } from '../texts/i18n';
import { LAST_GAME_STORAGE_KEY, saveLastGame } from './lastGame';
import { SnookrUiWelcome } from './SnookrUiWelcome';

const CLUB: Seat = { kind: 'claude', level: 'club' };

function setup() {
    const gameState = reactive({
        raceTo: 4,
        reds: 15,
        table: '12',
        rules: '',
        players: [{ name: 'Gracz 1' }, { name: 'Gracz 2' }],
        seats: [HUMAN, HUMAN],
        claudeConnection: null,
    }) as unknown as GameState;
    const onStart = vi.fn(() => Promise.resolve());
    // the preview draws a table on a canvas
    const wrapper = mount(SnookrUiWelcome, { props: { gameState, onStart }, global: { stubs: { SnookrUiWelcomePreview: true } } });
    const play = () => wrapper.find('.snookr-ui-welcome__play').trigger('click');
    return { wrapper, onStart, play };
}

afterEach(() => localStorage.removeItem(LAST_GAME_STORAGE_KEY));

describe('the welcome screen opens with the last match started (SNKR-114)', () => {
    it('Play starts the same match again', async () => {
        saveLastGame('9ball', ['Jacek', texts().ui.claude.name(null)], 5, 15, '7', 'wpa', true, [HUMAN, CLUB], 'winner');
        const { onStart, play } = setup();
        await play();

        expect(onStart).toHaveBeenCalledWith('pool', '9ball', ['Jacek', texts().ui.claude.name(null)], 5, 15, '7', 'wpa', true, [HUMAN, CLUB], 'winner');
    });

    it('one option changed, the others as in the last match', async () => {
        saveLastGame('regular', ['Ronnie', 'Judd'], 9, 6, '9', '', false, [HUMAN, HUMAN]);
        const { wrapper, onStart, play } = setup();
        await wrapper.findAll('.snookr-ui-welcome__name input')[1].setValue('Mark');
        await play();

        expect(onStart).toHaveBeenCalledWith('snooker', 'regular', ['Ronnie', 'Mark'], 9, 6, '9', '', false, [HUMAN, HUMAN], 'alternate');
    });

    it('a broken record: the welcome screen as without one', async () => {
        localStorage.setItem(LAST_GAME_STORAGE_KEY, '{"version":1,"discipline":"pool"');
        const { onStart, play } = setup();
        await play();

        expect(onStart).toHaveBeenCalledWith('snooker', 'regular', ['Gracz 1', 'Gracz 2'], 4, 15, '12', '', false, [HUMAN, HUMAN], 'alternate');
    });
});
