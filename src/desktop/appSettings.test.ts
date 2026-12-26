import { nextTick } from 'vue';
import { expect, it } from 'vitest';
import { appSettings, keepSettings, validSettings } from './appSettings';
import type { AppSettings } from './appSettings';

const DEFAULTS: AppSettings = {
    program: null, player1Model: 'sonnet', player2Model: 'sonnet', commentatorModel: 'sonnet', trainingModel: 'sonnet', saveTokens: true, replayFolder: null, saveReplays: false,
    updateCheck: true, updateChecked: 0, updateWaits: false, updateHidden: null,
};

it('takes the settings saved and the defaults for the rest (SNKR-183)', () => {
    expect(validSettings(null)).toEqual(DEFAULTS);
    expect(validSettings({ program: 'C:\\claude.exe', player2Model: 'claude-opus-4-8', saveTokens: false })).toEqual({ ...DEFAULTS, program: 'C:\\claude.exe', player2Model: 'claude-opus-4-8', saveTokens: false });
    expect(validSettings({ program: ' ', player1Model: '--model x', commentatorModel: 5, saveTokens: 'no' })).toEqual(DEFAULTS);
});

it('gives both players the one model they had before (SNKR-193)', () => {
    expect(validSettings({ playerModel: 'haiku' })).toEqual({ ...DEFAULTS, player1Model: 'haiku', player2Model: 'haiku' });
});

it('saves every change in its order, also after a failed one', async () => {
    const written: AppSettings[] = [];
    let fails = true;
    await keepSettings({
        read: () => Promise.resolve({ player1Model: 'haiku' }),
        write: settings => {
            if (fails) {
                fails = false;
                return Promise.reject(new Error('the disk is full'));
            }
            written.push(settings);
            return Promise.resolve();
        },
    });
    expect(appSettings.player1Model).toBe('haiku');
    for (const each of ['opus', 'fable', 'sonnet']) {
        appSettings.player1Model = each;
        await nextTick();
    }
    await new Promise(resolve => setTimeout(resolve));
    expect(written.map(({ player1Model }) => player1Model)).toEqual(['fable', 'sonnet']);
});
