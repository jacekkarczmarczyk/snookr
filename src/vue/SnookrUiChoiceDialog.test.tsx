// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { beforeAll, describe, expect, it } from 'vitest';
import { SnookrUiChoiceDialog } from './SnookrUiChoiceDialog';

const CHOICE = { title: 'Foul', description: 'Ball not on potted', options: ['Claude plays', 'Gracz 1 plays again'], decider: 1 };

describe('the question dialog', () => {
    beforeAll(() => {
        // happy-dom has no modal dialogs
        HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
            this.setAttribute('open', '');
        };
    });

    it('waits for Claude: the buttons and the keys do nothing, and it says who decides', async () => {
        const chosen: number[] = [];
        const wrapper = mount(SnookrUiChoiceDialog, { props: { choice: CHOICE, waitingFor: 'Claude', onSelect: index => chosen.push(index) }, attachTo: document.body });

        const buttons = wrapper.findAll('button');
        expect(buttons.every(button => button.attributes('disabled') !== undefined)).toBe(true);
        await buttons[0].trigger('click');
        await wrapper.get('dialog').trigger('keydown', { key: '1' });
        expect(chosen).toEqual([]);
        expect(wrapper.text()).toContain('Claude');
        wrapper.unmount();
    });

    it('lets the people answer when nobody waits for Claude', async () => {
        const chosen: number[] = [];
        const wrapper = mount(SnookrUiChoiceDialog, { props: { choice: CHOICE, onSelect: index => chosen.push(index) }, attachTo: document.body });

        await wrapper.findAll('button')[1].trigger('click');
        await wrapper.get('dialog').trigger('keydown', { key: '1' });
        expect(chosen).toEqual([1, 0]);
        wrapper.unmount();
    });
});
