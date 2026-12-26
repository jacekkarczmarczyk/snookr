// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AskedShot } from '../match/gameState';
import { AskDialog } from './AskDialog';
import { TrainingToast } from './TrainingToast';

enableAutoUnmount(afterEach);

describe('the dialog with the words for Claude (SNKR-237)', () => {
    function dialog() {
        const [onSend, onClose] = [vi.fn(), vi.fn()];
        const asked: AskedShot = { ball: null, pocket: null, through: [], note: '', stage: 'pointing' };
        const wrapper = mount(AskDialog, { props: { asked, onSend, onClose } });
        return { asked, onSend, onClose, box: wrapper.find('dialog'), words: wrapper.find('textarea') };
    }

    it('Ctrl+Enter sends the words, Enter alone is a new line', async () => {
        const { asked, onSend, words } = dialog();
        await words.setValue('podwójny kick');
        expect(asked.note).toBe('podwójny kick');
        await words.trigger('keydown', { key: 'Enter' });
        expect(onSend).not.toHaveBeenCalled();
        await words.trigger('keydown', { key: 'Enter', ctrlKey: true });
        expect(onSend).toHaveBeenCalledOnce();
    });

    it('a click on the backdrop closes it, a press that only ends there does not', async () => {
        const { onClose, box, words } = dialog();
        await words.trigger('mousedown');
        await box.trigger('click');
        expect(onClose).not.toHaveBeenCalled();
        await box.trigger('mousedown');
        await box.trigger('click');
        expect(onClose).toHaveBeenCalledOnce();
    });
});

describe('the words over the table (SNKR-237)', () => {
    it('go with the × or when their time has run out; the same words said again have the whole time', async () => {
        const onGone = vi.fn();
        const wrapper = mount(TrainingToast, { props: { said: { text: 'Zagrane', refused: false }, onGone } });
        const time = () => wrapper.find('.snookr-ui-training-toast__time');
        expect(wrapper.text()).toBe('Zagrane');
        await wrapper.find('p').trigger('click');
        expect(onGone).not.toHaveBeenCalled();
        await wrapper.find('button').trigger('click');
        expect(onGone).toHaveBeenCalledTimes(1);
        await time().trigger('animationend');
        expect(onGone).toHaveBeenCalledTimes(2);

        const before = time().element;
        await wrapper.setProps({ said: { text: 'Zagrane', refused: false } });
        expect(time().element).not.toBe(before);
        await wrapper.setProps({ said: null });
        expect(time().exists()).toBe(false);
    });
});
