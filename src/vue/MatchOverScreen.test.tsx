// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { emptyStats } from '../match/matchStats';
import type { GameState } from '../match/gameState';
import { texts } from '../texts/i18n';
import { MatchOverScreen } from './MatchOverScreen';

const GAME_STATE = {
    players: [{ name: 'Ann', framesWon: 3 }, { name: 'Bob', framesWon: 5 }],
    winner: 1,
    seats: [{ kind: 'human' }, { kind: 'claude', level: 'efren' }],
    matchStats: { players: [{ ...emptyStats(), shots: 40 }, { ...emptyStats(), shots: 45 }], frames: [], duration: 600000, byPoints: false, reason: null },
} as unknown as GameState;

describe('the result of the match', () => {
    it('tells the winner, the frames and the statistics of the match (SNKR-91)', () => {
        const { ui } = texts();
        const wrapper = mount(MatchOverScreen, { props: { gameState: GAME_STATE, onMenu: () => undefined, onPlayAgain: () => undefined, onReplayShot: () => undefined } });

        expect(wrapper.text()).toContain(ui.wins('Bob'));
        expect(wrapper.text()).toContain(ui.stats.title);
        expect(wrapper.findAll('.snookr-ui-stats__value').map(cell => cell.text())).toContain('45');
        // the level under each name: an exact human, Claude
        expect(wrapper.findAll('.snookr-ui-match-over__level').map(level => level.text())).toEqual([ui.accuracy.short.exact, ui.claude.levelShort.efren]);
    });

    it('plays the match again or goes back to the menu (SNKR-97)', async () => {
        const { ui } = texts();
        const done: string[] = [];
        const wrapper = mount(MatchOverScreen, { props: { gameState: { ...GAME_STATE, canReplayShot: true }, onMenu: () => done.push('menu'), onPlayAgain: () => done.push('again'), onReplayShot: () => done.push('shot') } });

        const buttons = wrapper.findAll('button');
        expect(buttons.map(button => button.text())).toEqual([ui.playAgain, ui.shotReplay.last, ui.menu]);
        await buttons[0].trigger('click');
        await buttons[1].trigger('click');
        await buttons[2].trigger('click');
        expect(done).toEqual(['again', 'shot', 'menu']);
    });
});
