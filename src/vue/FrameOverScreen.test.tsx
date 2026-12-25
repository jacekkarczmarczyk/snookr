// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { beforeAll, describe, expect, it } from 'vitest';
import { emptyStats } from '../match/matchStats';
import type { FrameOver, GameState } from '../match/gameState';
import { texts } from '../texts/i18n';
import { formatDuration } from './StatsTable';
import { FrameOverScreen } from './FrameOverScreen';

const GAME_STATE = {
    players: [{ name: 'Ann', framesWon: 2 }, { name: 'Bob', framesWon: 1 }],
    seats: [{ kind: 'human', accuracy: 'club' }, { kind: 'claude', level: 'pro' }],
} as GameState;
const FRAME_OVER: FrameOver = {
    stats: {
        frame: 3,
        winner: 0,
        players: [
            { ...emptyStats(), shots: 10, pottingShots: 6, balls: 7, bestRun: 5, visits: 3 },
            { ...emptyStats(), shots: 8, pottingShots: 2, balls: 2, bestRun: 2, visits: 3, fouls: 1 },
        ],
        duration: 125000,
    },
    reason: 'Bob potted the 8 too soon',
    nextBreaker: 1,
    byPoints: false,
};

describe('the end of a frame (SNKR-90)', () => {
    beforeAll(() => {
        // happy-dom has no modal dialogs
        HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
            this.setAttribute('open', '');
        };
    });

    it('tells who won the frame and why, the frames, the statistics and who breaks next', () => {
        const { ui } = texts();
        const wrapper = mount(FrameOverScreen, { props: { gameState: GAME_STATE, frameOver: FRAME_OVER, onContinue: () => undefined, onReplayShot: () => undefined }, attachTo: document.body });

        const text = wrapper.text();
        expect(text).toContain(ui.frameWon('Ann', 3));
        expect(text).toContain('Bob potted the 8 too soon');
        expect(text).toContain(ui.breaksNext('Bob'));
        // the level under each name: of the hand of the human, of Claude
        expect(wrapper.findAll('.snookr-ui-match-over__level').map(level => level.text())).toEqual([ui.accuracy.short.club, ui.claude.levelShort.pro]);
        expect(text).toContain(ui.stats.duration(formatDuration(125000)));
        // the pool run, not the points; the better values marked: Ann's run, balls, success; Bob's... fouls worse
        expect(text).toContain(ui.stats.bestRun);
        expect(text).not.toContain(ui.stats.points);
        expect(wrapper.findAll('.snookr-ui-stats__value--better').map(cell => cell.text())).toEqual(['5', '7', '60%', '0']);
        wrapper.unmount();
    });

    it('goes on with the button and with Escape', async () => {
        let continued = 0;
        const wrapper = mount(FrameOverScreen, { props: { gameState: GAME_STATE, frameOver: FRAME_OVER, onContinue: () => continued++, onReplayShot: () => undefined }, attachTo: document.body });

        await wrapper.get('button').trigger('click');
        await wrapper.get('dialog').trigger('cancel');
        expect(continued).toBe(2);
        wrapper.unmount();
    });

    it('has the button of the last shot when there is one to play again (SNKR-163)', async () => {
        const { ui } = texts();
        let replayed = 0;
        const wrapper = mount(FrameOverScreen, { props: { gameState: { ...GAME_STATE, canReplayShot: true }, frameOver: FRAME_OVER, onContinue: () => undefined, onReplayShot: () => replayed++ }, attachTo: document.body });

        const buttons = wrapper.findAll('button');
        expect(buttons.map(button => button.text())).toEqual([ui.continue, ui.shotReplay.last]);
        await buttons[1].trigger('click');
        expect(replayed).toBe(1);
        wrapper.unmount();
    });
});
