// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { HUMAN } from '../players/seats';
import type { Seat } from '../players/seats';
import { displaySettings } from '../match/displaySettings';
import type { GameState } from '../match/gameState';
import { SpinPower } from '../match/SpinPower';
import { texts } from '../texts/i18n';
import { PlayerPanel } from './PlayerPanel';
import { ScoreBoard } from './ScoreBoard';

const CLAUDE: Seat = { kind: 'claude', level: 'pro' };

function board(seats: [Seat, Seat], currentPlayer: number, state: Partial<GameState> = {}) {
    const gameState = reactive({
        game: '8ball',
        players: [{ name: 'Ann', score: 0, framesWon: 0 }, { name: 'Claude', score: 0, framesWon: 0 }],
        seats,
        spinPower: new SpinPower(),
        currentGameState: { playing: false, shooting: true, settingCueBall: false },
        notes: [[], []],
        currentPlayer,
        raceTo: 4,
        rules: '',
        winner: null,
        choice: null,
        call: null,
        pushOutAllowed: true,
        callOptions: { pocket: true, safety: true },
        calling: false,
        shotClock: null,
        frameClock: null,
        claudeConnection: null,
        replay: null,
        claudeHeld: false,
        claudeListens: false,
        trial: null,
        training: null,
        canReplayShot: false,
        shotReplayPaused: false,
        ...state,
    }) as unknown as GameState;
    const nothing = () => undefined;
    const wrapper = mount(ScoreBoard, {
        props: { gameState, onMenu: nothing, onConcede: nothing, onExtendShotClock: nothing, onHoldClaude: nothing, onReplayShot: nothing },
        shallow: true,
        // the panels of the players are inside
        global: { stubs: { Bar: false } },
    });
    const button = (label: string) => wrapper.findAll<HTMLButtonElement>('.snookr-ui-board__declare').find(found => found.text() === label)!;
    return { gameState, button, wrapper };
}

// SNKR-204
it('shows in a replay who played in the match', () => {
    const { wrapper } = board([HUMAN, HUMAN], 0, { replay: { shot: 1, shots: 2, paused: true, commentary: 'none', seats: [CLAUDE, HUMAN] } });

    expect(wrapper.findAllComponents(PlayerPanel).map(panel => panel.props('seat'))).toEqual([CLAUDE, HUMAN]);
});

describe('the declarations on the board', () => {
    afterEach(() => void (displaySettings.mustCall = false));

    it('tells a human why the shot is not played yet when it must be declared (SNKR-155)', () => {
        const { ui } = texts();
        const told = (seats: [Seat, Seat], state: Partial<GameState> = {}) => !!board(seats, 0, state).button(ui.callFirst(ui.callShot));

        expect(told([HUMAN, CLAUDE])).toBe(false);
        displaySettings.mustCall = true;
        expect(told([HUMAN, CLAUDE])).toBe(true);
        expect(told([CLAUDE, HUMAN])).toBe(false);
        expect(told([HUMAN, CLAUDE], { call: { safety: true } })).toBe(false);
        expect(told([HUMAN, CLAUDE], { callOptions: null })).toBe(false);
        // snooker: the colour is nominated
        expect(board([HUMAN, CLAUDE], 0, { callOptions: { pocket: false, safety: false } }).button(ui.callFirst(ui.nominateBall))).toBeDefined();
    });

    // SNKR-169
    it('in the turn of Claude its declaration is seen, a click does not change it', async () => {
        const { ui } = texts();
        const { gameState, button } = board([HUMAN, CLAUDE], 1, { call: { safety: true } });

        expect(button(ui.safety).classes()).toContain('is-active');
        for (const label of [ui.safety, ui.callShot, ui.pushOut]) {
            expect(button(label).element.disabled).toBe(true);
            await button(label).trigger('click');
        }
        expect(gameState.call).toEqual({ safety: true });
        expect(gameState.calling).toBe(false);
    });

    it('a human sees what is called and that it can be changed (SNKR-230)', async () => {
        const { ui } = texts();
        const call = { pocket: 2 } as GameState['call'];
        const callOptions = { pocket: false, safety: false, pocketChoice: [2, 3] };
        const { gameState, button } = board([HUMAN, CLAUDE], 0, { call, callOptions });
        await button(ui.pocketChosen + ui.changeCall).trigger('click');
        expect(gameState.calling).toBe(true);
        expect(button(ui.pocketChosen)).toBeDefined();
        // nothing to change for a human in the turn of Claude
        expect(board([HUMAN, CLAUDE], 1, { call, callOptions }).button(ui.pocketChosen)).toBeDefined();
    });

    it.each([
        ['against Claude', [HUMAN, CLAUDE], 0],
        ['of two humans, the first player', [HUMAN, HUMAN], 0],
        ['of two humans, the second player', [HUMAN, HUMAN], 1],
    ] as [string, [Seat, Seat], number][])('a human declares in the match %s', async (_match, seats, player) => {
        const { ui } = texts();
        const { gameState, button } = board(seats, player);

        await button(ui.safety).trigger('click');
        expect(gameState.call).toEqual({ safety: true });
        await button(ui.pushOut).trigger('click');
        expect(gameState.call).toEqual({ pushOut: true });
        await button(ui.callShot).trigger('click');
        expect(gameState.calling).toBe(true);
    });
});
