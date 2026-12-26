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
        muted: false,
        spinPower: new SpinPower(),
        currentGameState: { playing: false, shooting: true, settingCueBall: false },
        training: { off: [], canRestore: false, canUndo: false, canRedo: false, canReplay: false, replay: null, ...training },
    }) as unknown as GameState;
    const replay = vi.fn();
    const asked = { restore: vi.fn(), undo: vi.fn(), redo: vi.fn(), clear: vi.fn(), rack: vi.fn(), take: vi.fn(), put: vi.fn() };
    const wrapper = mount(TrainingBoard, {
        props: { gameState, training: asked as unknown as Training, onReplay: replay, onMenu: () => undefined },
        shallow: true,
        global: { stubs: { Bar: false, RoundButton: false } },
    });
    const button = (label: string) => wrapper.findAll<HTMLButtonElement>('button').find(found => found.text() === label)!;
    return { gameState, asked, replay, wrapper, button };
}

describe('the board of the training (SNKR-225)', () => {
    it('R brings the layout back', () => {
        const { asked } = board();
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', ctrlKey: true }));
        expect(asked.restore).not.toHaveBeenCalled();
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
        expect(asked.restore).toHaveBeenCalledOnce();
    });

    it('what was done last is taken back by the button and by Ctrl+Z', async () => {
        const { ui } = texts();
        expect(board().button(ui.training.undo).element.disabled).toBe(true);
        const { asked, button } = board({ canUndo: true });
        await button(ui.training.undo).trigger('click');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }));
        expect(asked.undo).toHaveBeenCalledTimes(1);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
        expect(asked.undo).toHaveBeenCalledTimes(2);
        expect(asked.redo).not.toHaveBeenCalled();
    });

    it('and done again by the button, Ctrl+Y and Ctrl+Shift+Z', async () => {
        const { ui } = texts();
        expect(board({ canUndo: true }).button(ui.training.redo).element.disabled).toBe(true);
        const { asked, button } = board({ canRedo: true });
        await button(ui.training.redo).trigger('click');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Z', ctrlKey: true, shiftKey: true }));
        expect(asked.redo).toHaveBeenCalledTimes(3);
        expect(asked.undo).not.toHaveBeenCalled();
    });

    it('the loudspeaker only turns the sound off and on', async () => {
        const { ui } = texts();
        const { gameState, wrapper } = board();
        await wrapper.find(`[title="${ui.training.soundOff}"]`).trigger('click');
        expect(gameState.muted).toBe(true);
        await wrapper.find(`[title="${ui.training.soundOn}"]`).trigger('click');
        expect(gameState.muted).toBe(false);
    });

    it('the layout may be restored only when there is one to go back to', async () => {
        const { ui } = texts();
        expect(board().button(ui.training.restore).element.disabled).toBe(true);
        expect(board({ canRestore: true }).button(ui.training.restore).element.disabled).toBe(false);
    });

    it('the shots are played again; meanwhile the table is only watched', async () => {
        const { ui } = texts();
        const click = async ({ wrapper }: ReturnType<typeof board>) => wrapper.find(`[title="${ui.training.replay}"]`).trigger('click');
        const none = board();
        await click(none);
        expect(none.replay).not.toHaveBeenCalled();
        const some = board({ canReplay: true });
        await click(some);
        expect(some.replay).toHaveBeenCalledOnce();

        const all = { canReplay: true, canUndo: true, canRedo: true, canRestore: true, off: [{ id: 1, look: RED }] };
        const watched = board({ ...all, replay: { shot: 1, of: 2 } });
        await click(watched);
        expect(watched.replay).not.toHaveBeenCalled();
        const { asked, wrapper } = watched;
        const buttons = wrapper.findAll<HTMLButtonElement>('.snookr-ui-training button');
        expect(buttons).toHaveLength(6);
        expect(buttons.every(each => each.element.disabled)).toBe(true);
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
        expect(asked.restore).not.toHaveBeenCalled();
        expect(asked.undo).not.toHaveBeenCalled();
    });

    it('the balls off the table are there to be taken, the same ones together', async () => {
        const off = [{ id: 1, look: RED }, { id: 2, look: RED }, { id: 20, look: BLACK }];
        const { asked, wrapper } = board({ off });
        const balls = () => wrapper.findAll('.snookr-ui-training__off button');
        expect(balls().map(ball => ball.text())).toEqual(['×2', '']);
        await balls()[1].trigger('mousedown');
        expect(asked.take).toHaveBeenCalledWith(20);
        await balls()[0].trigger('click');
        expect(asked.put).toHaveBeenCalledWith(1);
    });
});
