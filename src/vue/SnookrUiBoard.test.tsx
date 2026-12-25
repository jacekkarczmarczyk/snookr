// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { reactive } from 'vue';
import { HUMAN } from '../classes/seats';
import type { Seat } from '../classes/seats';
import type { GameState } from '../classes/SnookrController';
import { SpinPower } from '../classes/SpinPower';
import { texts } from '../texts/i18n';
import { SnookrUiBoard } from './SnookrUiBoard';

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
        ...state,
    }) as unknown as GameState;
    const nothing = () => undefined;
    const wrapper = mount(SnookrUiBoard, {
        props: { gameState, onMenu: nothing, onConcede: nothing, onExtendShotClock: nothing, onHoldClaude: nothing },
        shallow: true,
    });
    const button = (label: string) => wrapper.findAll<HTMLButtonElement>('.snookr-ui-board__declare').find(found => found.text() === label)!;
    return { gameState, button };
}

describe('the declarations on the board', () => {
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
