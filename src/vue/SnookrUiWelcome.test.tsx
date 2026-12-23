// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { HUMAN } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { texts } from '../texts/i18n';
import { GAME_OPTIONS_STORAGE_KEY, saveGameOptions } from './gameOptions';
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
    // a click on the game opens its dialog, its Play starts the match (SNKR-75)
    const open = () => wrapper.find('.snookr-ui-game-list__row.is-selected').trigger('click');
    const play = async () => {
        await open();
        await wrapper.find('.snookr-ui-start-dialog__play').trigger('click');
    };
    return { wrapper, onStart, open, play };
}

beforeAll(() => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
        this.open = true;
    };
});

afterEach(() => {
    localStorage.removeItem(LAST_GAME_STORAGE_KEY);
    localStorage.removeItem(GAME_OPTIONS_STORAGE_KEY);
});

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

describe('the dialog after Play (SNKR-75)', () => {
    it('has the choices of the game, as it was last played; Play starts with them', async () => {
        saveLastGame('9ball', ['A', 'B'], 5, 15, '9', '', false, [HUMAN, HUMAN]);
        saveGameOptions('9ball', { reds: 15, table: '9', rules: '', clock: false, breaks: 'winner' });
        const { wrapper, onStart, open } = setup();
        await open();

        const labels = wrapper.findAll('.snookr-ui-start-dialog__label').map(label => label.text());
        expect(labels).toContain(texts().ui.start.breaks);
        expect(labels).toContain(texts().ui.start.table);
        expect(labels).not.toContain(texts().ui.start.reds);
        expect(onStart).not.toHaveBeenCalled();
    });

    it('a choice changed in the dialog goes into the match; Cancel starts nothing', async () => {
        saveLastGame('regular', ['A', 'B'], 3, 15, '12', '', false, [HUMAN, HUMAN]);
        const { wrapper, onStart, open } = setup();
        await open();
        await wrapper.find('.snookr-ui-claude-connect-dialog__buttons button').trigger('click');
        expect(wrapper.find('.snookr-ui-start-dialog').exists()).toBe(false);
        expect(onStart).not.toHaveBeenCalled();

        await open();
        const breaks = wrapper.findAll('.snookr-ui-start-dialog__choice').find(choice => choice.text().startsWith(texts().ui.start.breaks))!;
        await breaks.findAll('button').find(button => button.text() === texts().ui.breaks.winner)!.trigger('click');
        await wrapper.find('.snookr-ui-start-dialog__play').trigger('click');

        expect(onStart).toHaveBeenCalledWith('snooker', 'regular', ['A', 'B'], 3, 15, '12', '', false, [HUMAN, HUMAN], 'winner');
    });
});
