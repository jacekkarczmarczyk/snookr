import { nextTick } from 'vue';
import { expect, it } from 'vitest';
import { claudeSettings, keepSettings, validSettings } from './claudeSettings';
import type { ClaudeSettings } from './claudeSettings';

const DEFAULTS: ClaudeSettings = { program: null, playerModel: 'sonnet', commentatorModel: 'sonnet', commentary: false };

it('takes the settings saved and the defaults for the rest (SNKR-183)', () => {
    expect(validSettings(null)).toEqual(DEFAULTS);
    expect(validSettings({ program: 'C:\\claude.exe', playerModel: 'claude-opus-4-8', commentary: true })).toEqual({ ...DEFAULTS, program: 'C:\\claude.exe', playerModel: 'claude-opus-4-8', commentary: true });
    expect(validSettings({ program: ' ', playerModel: '--model x', commentatorModel: 5, commentary: 'yes' })).toEqual(DEFAULTS);
});

it('saves every change in its order, also after a failed one', async () => {
    const written: ClaudeSettings[] = [];
    let fails = true;
    await keepSettings({
        read: () => Promise.resolve({ playerModel: 'haiku' }),
        write: settings => {
            if (fails) {
                fails = false;
                return Promise.reject(new Error('the disk is full'));
            }
            written.push(settings);
            return Promise.resolve();
        },
    });
    expect(claudeSettings.playerModel).toBe('haiku');
    for (const playerModel of ['opus', 'fable', 'sonnet']) {
        claudeSettings.playerModel = playerModel;
        await nextTick();
    }
    await new Promise(resolve => setTimeout(resolve));
    expect(written.map(({ playerModel }) => playerModel)).toEqual(['fable', 'sonnet']);
});
