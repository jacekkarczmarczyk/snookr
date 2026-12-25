// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { HUMAN } from '../players/seats';
import type { BallLook } from '../drawing';
import type { GameState, TrainingState } from '../match/gameState';
import { SpinPower } from '../match/SpinPower';
import type { Training } from '../match/Training';
import { texts } from '../texts/i18n';
import { TrainingBoard } from './TrainingBoard';

enableAutoUnmount(afterEach);

const RED: BallLook = { base: '#c00', stripe: null, number: null };
const BLACK: BallLook = { base: '#111', stripe: null, number: null };

function board(training: Partial<TrainingState> = {}) {
    const gameState = reactive({
        seats: [HUMAN, HUMAN],
        spinPower: new SpinPower(),
        currentGameState: { playing: false, shooting: true, settingCueBall: false },
        training: { arranging: true, off: [], canRestore: false, ...training },
    }) as unknown as GameState;
    const asked = { arrange: vi.fn(), restore: vi.fn(), clear: vi.fn(), rack: vi.fn(), take: vi.fn(), put: vi.fn() };
    const wrapper = mount(TrainingBoard, {
        props: { gameState, training: asked as unknown as Training, onMenu: () => undefined },
        shallow: true,
        global: { stubs: { Bar: false } },
    });
    const button = (label: string) => wrapper.findAll<HTMLButtonElement>('button').find(found => found.text() === label)!;
    return { gameState, asked, wrapper, button };
}

describe('the board of the training (SNKR-225)', () => {
    it('switches between playing and arranging, also by the key U; R brings the layout back', async () => {
        const { ui } = texts();
        const { gameState, asked, button } = board();
        expect(button(ui.training.arrange).classes()).toContain('is-active');
        await button(ui.training.play).trigger('click');
        expect(asked.arrange).toHaveBeenLastCalledWith(false);

        gameState.training!.arranging = false;
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyU' }));
        expect(asked.arrange).toHaveBeenLastCalledWith(true);
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', ctrlKey: true }));
        expect(asked.restore).not.toHaveBeenCalled();
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
        expect(asked.restore).toHaveBeenCalledOnce();
    });

    it('the layout may be restored only when there is one to go back to', async () => {
        const { ui } = texts();
        expect(board().button(ui.training.restore).element.disabled).toBe(true);
        expect(board({ canRestore: true }).button(ui.training.restore).element.disabled).toBe(false);
    });

    it('the balls off the table are there to be taken, the same ones together, only while they are arranged', async () => {
        const off = [{ id: 1, look: RED }, { id: 2, look: RED }, { id: 20, look: BLACK }];
        const { gameState, asked, wrapper } = board({ off });
        const balls = () => wrapper.findAll('.snookr-ui-training__off button');
        expect(balls().map(ball => ball.text())).toEqual(['×2', '']);
        await balls()[1].trigger('mousedown');
        expect(asked.take).toHaveBeenCalledWith(20);
        await balls()[0].trigger('click');
        expect(asked.put).toHaveBeenCalledWith(1);

        gameState.training!.arranging = false;
        await wrapper.vm.$nextTick();
        expect(balls()).toHaveLength(0);
    });
});
