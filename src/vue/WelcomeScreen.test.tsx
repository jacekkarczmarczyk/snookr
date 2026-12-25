// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import type { GameState } from '../match/gameState';
import { HUMAN } from '../players/seats';
import type { Seat } from '../players/seats';
import { CLAUDE_API } from '../claude/claudeView';
import { LEVEL_TRAITS } from '../players/traits';
import { texts } from '../texts/i18n';
import { GAME_OPTIONS_STORAGE_KEY, saveGameOptions } from './gameOptions';
import { LAST_GAME_STORAGE_KEY, saveLastGame } from './lastGame';
import { WelcomeScreen } from './WelcomeScreen';

const CLUB: Seat = { kind: 'claude', level: 'club' };

// the dialog of the traits loads a table for its trials (traitTrials.test.ts): not here
vi.mock('../table/GameLoader', () => ({
    GameLoader: class {
        loadPool = () => new Promise(() => undefined);
    },
}));

/** @param claude whether Claude can be connected with the page */
function setup(claude = true) {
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
    const onTrain = vi.fn();
    // the preview draws a table on a canvas
    const wrapper = mount(WelcomeScreen, { props: { gameState, onStart, onTrain }, global: { stubs: { WelcomePreview: true }, provide: claude ? { [CLAUDE_API as symbol]: {} } : {} } });
    // Play beside the game opens its dialog, the Play there starts the match (SNKR-75)
    const open = () => wrapper.find('.snookr-ui-welcome__start .snookr-ui-gold-button').trigger('click');
    const play = async () => {
        await open();
        await wrapper.find('.snookr-ui-start-dialog__play').trigger('click');
    };
    return { wrapper, gameState, onStart, onTrain, open, play };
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
        saveLastGame('9ball', ['Jacek', texts().ui.claude.name(null)], 5, 15, '7', 'kitchen', true, [HUMAN, CLUB], 'winner');
        const { onStart, play } = setup();
        await play();

        expect(onStart).toHaveBeenCalledWith('pool', '9ball', ['Jacek', texts().ui.claude.name(null)], 5, 15, '7', 'kitchen', true, [HUMAN, CLUB], 'winner');
    });

    it('where Claude cannot be connected with the page only people play (SNKR-181)', async () => {
        saveLastGame('9ball', ['Jacek', 'Judd'], 5, 15, '7', 'kitchen', true, [HUMAN, CLUB], 'winner');
        const { wrapper, onStart, play } = setup(false);
        expect(wrapper.find('.snookr-ui-welcome__seat').exists()).toBe(false);
        await play();

        expect(onStart).toHaveBeenCalledWith('pool', '9ball', ['Jacek', 'Judd'], 5, 15, '7', 'kitchen', true, [HUMAN, HUMAN], 'winner');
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

describe('the own traits of a player of Claude (SNKR-142)', () => {
    const openTraits = async () => {
        saveLastGame('9ball', ['A', 'Claude'], 5, 15, '9', 'box', false, [HUMAN, CLUB]);
        const all = setup();
        await all.wrapper.findAll('.snookr-ui-welcome__level')[1].trigger('click');
        await all.wrapper.find('.snookr-ui-welcome__customize').trigger('click');
        const done = () => all.wrapper.find('.snookr-ui-traits .snookr-ui-start-dialog__play').trigger('click');
        return { ...all, done };
    };

    it('a slider moved makes the own player, and the match starts with it', async () => {
        const { wrapper, onStart, play, done } = await openTraits();
        await wrapper.find('.snookr-ui-traits input').setValue('90');
        await done();
        expect(wrapper.find('.snookr-ui-traits').exists()).toBe(false);
        expect(wrapper.findAll('.snookr-ui-welcome__level')[1].text()).toContain(texts().ui.claude.traits.own);

        await play();
        const own: Seat = { kind: 'claude', level: 'club', traits: { ...LEVEL_TRAITS.club, accuracy: 90 } };
        expect(onStart).toHaveBeenCalledWith('pool', '9ball', ['A', 'Claude'], 5, 15, '9', 'box', false, [HUMAN, own], 'alternate');
    });

    it('a slider held tells what its trait gives, let go anywhere it tells no more', async () => {
        const { wrapper } = await openTraits();
        const meaning = () => wrapper.find('.snookr-ui-traits__meaning');
        const head = wrapper.findAll('.snookr-ui-traits input')[3];
        const { head: words } = texts().ui.claude.traits.meanings;
        expect(meaning().exists()).toBe(false);

        await head.trigger('pointerdown');
        await vi.waitFor(() => expect(meaning().text()).toBe(words(3, 'club').join('')));
        await head.setValue('100');
        await vi.waitFor(() => expect(meaning().text()).toBe(words(5, 'efren').join('')));

        window.dispatchEvent(new Event('pointerup'));
        await nextTick();
        expect(meaning().exists()).toBe(false);
    });

    it('the traits of a level are the level', async () => {
        const { wrapper, onStart, play, done } = await openTraits();
        await wrapper.findAll('.snookr-ui-traits .snookr-ui-start-dialog__tabs button').find(button => button.text() === texts().ui.claude.levelShort.pro)!.trigger('click');
        await done();
        await play();
        expect(onStart).toHaveBeenCalledWith('pool', '9ball', ['A', 'Claude'], 5, 15, '9', 'box', false, [HUMAN, { kind: 'claude', level: 'pro' }], 'alternate');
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

    it('a click on a game shows it, nothing starts before Play', async () => {
        saveLastGame('9ball', ['A', 'B'], 5, 15, '9', '', false, [HUMAN, HUMAN]);
        const { wrapper, onStart, play } = setup();
        const shown = () => wrapper.find('.snookr-ui-welcome__preview-name').text();
        const row = wrapper.findAll('.snookr-ui-game-list__row').find(each => each.text().includes(texts().ui.games['10ball'].name))!;
        await row.trigger('mouseenter');
        expect(shown()).toBe(texts().ui.games['9ball'].name);
        await row.trigger('click');
        expect(shown()).toBe(texts().ui.games['10ball'].name);
        expect(wrapper.find('.snookr-ui-start-dialog').exists()).toBe(false);
        await play();
        expect(onStart).toHaveBeenCalledWith('pool', '10ball', ...Array(8).fill(expect.anything()));
    });

    it('Train opens the table with its choices, without a match (SNKR-225)', async () => {
        saveLastGame('9ball', ['A', 'Claude'], 5, 15, '7', 'kitchen', false, [HUMAN, CLUB]);
        const { wrapper, onStart, onTrain } = setup();
        await wrapper.find('.snookr-ui-welcome__train').trigger('click');
        const labels = wrapper.findAll('.snookr-ui-start-dialog__label').map(label => label.text());
        expect(labels).toContain(texts().ui.start.table);
        expect(labels).not.toContain(texts().ui.start.breaks);
        expect(labels).not.toContain(texts().ui.start.threeBalls);
        await wrapper.find('.snookr-ui-start-dialog__play').trigger('click');

        expect(onTrain).toHaveBeenCalledWith('pool', '9ball', 15, '7', 'kitchen');
        expect(onStart).not.toHaveBeenCalled();
    });

    // SNKR-122: the break box, the three-ball rule and the ball on the spot, each on its own; the table and the clock stay
    it('one rule of 9-ball changed leaves the other options', async () => {
        saveLastGame('9ball', ['A', 'B'], 5, 15, '7', 'box', true, [HUMAN, HUMAN]);
        const { wrapper, onStart, open } = setup();
        await open();
        const threeBalls = wrapper.findAll('.snookr-ui-start-dialog__choice').find(choice => choice.text().startsWith(texts().ui.start.threeBalls))!;
        await threeBalls.findAll('button').find(button => button.text() === texts().ui.start.yes)!.trigger('click');
        await wrapper.find('.snookr-ui-start-dialog__play').trigger('click');

        expect(onStart).toHaveBeenCalledWith('pool', '9ball', ['A', 'B'], 5, 15, '7', 'breakbox', true, [HUMAN, HUMAN], 'alternate');
    });

    // SNKR-133: first the rules and the table only, the connection of Claude after Play
    describe('Claude not connected yet', () => {
        const openWithClaude = async () => {
            saveLastGame('9ball', ['A', 'Claude'], 5, 15, '9', '', false, [HUMAN, CLUB]);
            const all = setup();
            all.gameState.claudeConnection = { players: [false, false], commentator: false };
            await all.open();
            const connect = () => all.wrapper.find('.snookr-ui-start-dialog__claude').exists();
            const button = (name: 'play' | 'back') => name === 'play' ? all.wrapper.find('.snookr-ui-start-dialog__play') : all.wrapper.find('.snookr-ui-claude-connect-dialog__buttons button');
            return { ...all, connect, button };
        };

        it('Play leads to the connection, and back; Claude connecting there starts the match', async () => {
            const { gameState, onStart, connect, button } = await openWithClaude();
            expect(connect()).toBe(false);
            await button('play').trigger('click');
            expect(connect()).toBe(true);
            expect(onStart).not.toHaveBeenCalled();
            await button('back').trigger('click');
            expect(connect()).toBe(false);

            await button('play').trigger('click');
            gameState.claudeConnection = { players: [false, true], commentator: false };
            await nextTick();
            expect(onStart).toHaveBeenCalledTimes(1);
        });

        it('Claude connecting while the options are chosen does not start the match', async () => {
            const { gameState, onStart, button } = await openWithClaude();
            gameState.claudeConnection = { players: [false, true], commentator: false };
            await nextTick();
            expect(onStart).not.toHaveBeenCalled();
            await button('play').trigger('click');
            expect(onStart).toHaveBeenCalledTimes(1);
        });
    });
});
