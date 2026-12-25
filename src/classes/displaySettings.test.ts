import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { DISPLAY_STORAGE_KEY, displaySettings, loadDisplaySettings, THINKING } from './displaySettings';

const load = (saved: string | null) => loadDisplaySettings({ getItem: () => saved });

describe('what the players see on the table (SNKR-164)', () => {
    it('by default the balls of the thought roll, the plan is drawn, a human aims with the ghost ball alone; so too with a setting that is not valid', () => {
        const defaults = { thinking: 'ghosts', plan: true, aiming: 'off', aimingHeld: false };
        [null, '{}', 'null', '[1', JSON.stringify({ thinking: 'dreams', plan: 'no', aiming: 1, aimingHeld: 'yes' })].forEach(saved => expect(load(saved)).toEqual(defaults));
    });

    it('is as it was set', () => {
        THINKING.forEach(each => {
            const settings = { thinking: each, plan: false, aiming: each, aimingHeld: true };
            expect(load(JSON.stringify(settings))).toEqual(settings);
        });
    });

    it('a change is remembered', async () => {
        const setItem = vi.fn();
        vi.stubGlobal('localStorage', { setItem });
        displaySettings.thinking = 'off';
        displaySettings.plan = false;
        displaySettings.aiming = 'lines';
        displaySettings.aimingHeld = true;
        await nextTick();
        vi.unstubAllGlobals();
        expect(setItem).toHaveBeenCalledWith(DISPLAY_STORAGE_KEY, expect.any(String));
        expect(load(setItem.mock.calls[0][1] as string)).toEqual({ thinking: 'off', plan: false, aiming: 'lines', aimingHeld: true });
    });
});
