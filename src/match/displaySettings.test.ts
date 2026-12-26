import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { COMMENTARY_VIEWS, DISPLAY_STORAGE_KEY, displaySettings, loadDisplaySettings, THINKING, thinkingHidden, TRAINING_DISPLAY_STORAGE_KEY, trainingDisplay } from './displaySettings';

const load = (saved: string | null) => loadDisplaySettings({ getItem: () => saved });

describe('what the players see on the table (SNKR-164)', () => {
    it('by default the balls of the thought roll, the plan is drawn, a human aims with the ghost ball alone; so too with a setting that is not valid', () => {
        const defaults = { thinking: 'ghosts', plan: true, aiming: 'off', aimingHeld: false, commentary: 'both', replaySlowdown: 1, mustCall: false };
        [null, '{}', 'null', '[1', JSON.stringify({ thinking: 'dreams', plan: 'no', aiming: 1, aimingHeld: 'yes', commentary: 'loud', replaySlowdown: 3, mustCall: 1 })].forEach(saved => expect(load(saved)).toEqual(defaults));
    });

    it('is as it was set', () => {
        THINKING.forEach(each => {
            const settings = { thinking: each, plan: false, aiming: each, aimingHeld: true, commentary: COMMENTARY_VIEWS[1], replaySlowdown: 16, mustCall: true };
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
        displaySettings.commentary = 'thinking';
        displaySettings.replaySlowdown = 4;
        displaySettings.mustCall = true;
        await nextTick();
        vi.unstubAllGlobals();
        expect(setItem).toHaveBeenCalledWith(DISPLAY_STORAGE_KEY, expect.any(String));
        expect(load(setItem.mock.calls[0][1] as string)).toEqual({ thinking: 'off', plan: false, aiming: 'lines', aimingHeld: true, commentary: 'thinking', replaySlowdown: 4, mustCall: true });
    });

    it('the training has its own settings, the thinking of Claude in lines at first (SNKR-231, SNKR-233)', async () => {
        const setItem = vi.fn();
        vi.stubGlobal('localStorage', { setItem });
        const ofMatches = { ...displaySettings };
        trainingDisplay.aiming = 'streaks';
        await nextTick();
        vi.unstubAllGlobals();
        expect(setItem.mock.calls).toEqual([[TRAINING_DISPLAY_STORAGE_KEY, JSON.stringify({ thinking: 'lines', aiming: 'streaks', aimingHeld: false })]]);
        expect(displaySettings).toEqual(ofMatches);
    });

    it('the thinking and the plan of Claude give way to the commentator as it was chosen (SNKR-158)', () => {
        // in turns: only while something is drawn
        expect([thinkingHidden('both', true, true), thinkingHidden('both', true, false)]).toEqual([true, false]);
        // the drawing only: never with a commentator heard, but as always without one
        expect([thinkingHidden('commentator', true, false), thinkingHidden('commentator', false, false)]).toEqual([true, false]);
        expect(thinkingHidden('thinking', true, true)).toBe(false);
    });
});
