import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { DISPLAY_STORAGE_KEY, displaySettings, loadDisplaySettings, THINKING } from './displaySettings';

const load = (saved: string | null) => loadDisplaySettings({ getItem: () => saved });

describe('what the players see on the table (SNKR-164)', () => {
    it('by default the balls of the thought roll and the plan is drawn; so too with a setting that is not valid', () => {
        const defaults = { thinking: 'ghosts', plan: true };
        [null, '{}', 'null', '[1', JSON.stringify({ thinking: 'dreams', plan: 'no' })].forEach(saved => expect(load(saved)).toEqual(defaults));
    });

    it('is as it was set', () => {
        THINKING.forEach(thinking => expect(load(JSON.stringify({ thinking, plan: false }))).toEqual({ thinking, plan: false }));
    });

    it('a change is remembered', async () => {
        const setItem = vi.fn();
        vi.stubGlobal('localStorage', { setItem });
        displaySettings.thinking = 'off';
        displaySettings.plan = false;
        await nextTick();
        vi.unstubAllGlobals();
        expect(setItem).toHaveBeenCalledWith(DISPLAY_STORAGE_KEY, expect.any(String));
        expect(load(setItem.mock.calls[0][1] as string)).toEqual({ thinking: 'off', plan: false });
    });
});
