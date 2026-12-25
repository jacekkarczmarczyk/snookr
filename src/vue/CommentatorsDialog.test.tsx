// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { commentatorChoices } from '../commentary/commentatorSettings';
import { setLocale } from '../texts/i18n';
import { CommentatorsDialog } from './CommentatorsDialog';

const VOICES = [
    { name: 'Microsoft Adam - Polish (Poland)', lang: 'pl-PL' },
    { name: 'Microsoft Paulina - Polish (Poland)', lang: 'pl-PL' },
    { name: 'Google UK English Male', lang: 'en-GB' },
];

describe('the dialog of the commentators (SNKR-173)', () => {
    const reset = () => Object.assign(commentatorChoices, { two: false, first: { id: null, voice: null }, second: { id: null, voice: null }, draws: true });
    beforeEach(() => {
        reset();
        setLocale('pl');
        vi.stubGlobal('speechSynthesis', { getVoices: () => VOICES, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    });
    afterEach(() => {
        reset();
        vi.unstubAllGlobals();
    });

    async function open() {
        const wrapper = mount(CommentatorsDialog, { attachTo: document.body });
        await nextTick();
        const selects = () => wrapper.findAll('select');
        const options = (index: number) => selects()[index].findAll('option').map(option => option.text());
        return { wrapper, selects, options };
    }

    it('offers one commentator of either language with the voices of its language', async () => {
        const { wrapper, selects, options } = await open();
        expect(selects()).toHaveLength(3);
        expect(wrapper.findAll('optgroup').map(group => group.attributes('label'))).toEqual(['Po polsku', 'Po angielsku']);
        expect(options(2)).toEqual(['Dobrany (Adam)', 'Adam', 'Paulina']);
        await selects()[1].setValue('wagstaff');
        expect(commentatorChoices.first).toEqual({ id: 'wagstaff', voice: null });
        expect(options(2)).toEqual(['Dobrany (Google UK Male)', 'Google UK Male']);
        wrapper.unmount();
    });

    it('a second one is of the language of the first and never the same; the voice goes with the person', async () => {
        const { wrapper, selects, options } = await open();
        await selects()[0].setValue('2');
        expect(selects()).toHaveLength(5);
        expect(options(3).some(name => name.startsWith('Jacenty Gmyrek'))).toBe(false);
        expect(options(3).some(name => name.startsWith('Jonty Partridge'))).toBe(false);
        expect((selects()[3].element as HTMLSelectElement).value).toBe('kredowska');
        expect(options(4)[0]).toBe('Dobrany (Paulina)');
        await selects()[4].setValue(VOICES[0].name);
        expect(commentatorChoices.second).toEqual({ id: 'kredowska', voice: VOICES[0].name });
        await selects()[3].setValue('krogulec');
        expect(commentatorChoices.second).toEqual({ id: 'krogulec', voice: null });
        await wrapper.find('input[type="checkbox"]').setValue(false);
        expect(commentatorChoices.draws).toBe(false);
        wrapper.unmount();
    });
});
