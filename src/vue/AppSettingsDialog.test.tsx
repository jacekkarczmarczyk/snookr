// @vitest-environment happy-dom
import { invoke } from '@tauri-apps/api/core';
import { createApp, nextTick } from 'vue';
import type { App } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { appSettings, validSettings } from '../desktop/appSettings';
import { updates } from '../desktop/updates';
import { setLocale } from '../texts/i18n';
import { AppSettingsDialog } from './AppSettingsDialog';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const MODELS = [
    { value: 'default', name: 'Default', description: '', more: false },
    { value: 'sonnet', name: 'Sonnet 5.5', description: '', more: false },
    { value: 'haiku', name: 'Haiku 5.5', description: '', more: false },
    { value: 'claude-opus-4-8', name: 'Opus 4.8', description: '', more: true },
];

/** The app: Claude Code is found by itself, or in the one file */
const answers: Record<string, (args: { program: string | null }) => unknown> = {
    claude_find: ({ program }) => {
        if (program === 'C:\\wrong.exe') {
            throw { kind: 'noFile', path: program } as unknown as Error;
        }
        return { path: program ?? 'C:\\bin\\claude.exe', version: '2.1.352' };
    },
    claude_models: () => MODELS,
    program_choose: () => 'C:\\wrong.exe',
};

let app: App;
const settle = async (): Promise<void> => {
    await new Promise(resolve => setTimeout(resolve));
    await nextTick();
};
const button = (words: string) => [...document.querySelectorAll('button')].find(each => each.textContent === words);

beforeEach(async () => {
    setLocale('en');
    vi.mocked(invoke).mockImplementation((command, args) => Promise.resolve().then(() => answers[command](args as never)));
    Object.assign(appSettings, validSettings(null));
    document.body.innerHTML = '<div id="app"></div>';
    app = createApp(AppSettingsDialog);
    app.mount('#app');
    await settle();
});

afterEach(() => app.unmount());

it('says where Claude Code is and lets the models of the account be chosen (SNKR-183)', () => {
    expect(document.body.textContent).toContain('Claude Code 2.1.352');
    expect(document.body.textContent).toContain('C:\\bin\\claude.exe');
    const [player, second, commentator, training] = document.querySelectorAll('select');
    expect([...player.querySelectorAll('option')].map(each => each.textContent)).toEqual(['Sonnet 5.5', 'Haiku 5.5', 'Opus 4.8']);
    expect([...player.querySelectorAll('optgroup option')].map(each => each.textContent)).toEqual(['Opus 4.8']);
    player.value = 'haiku';
    player.dispatchEvent(new Event('change'));
    second.value = 'sonnet';
    second.dispatchEvent(new Event('change'));
    commentator.value = 'claude-opus-4-8';
    commentator.dispatchEvent(new Event('change'));
    training.value = 'haiku';
    training.dispatchEvent(new Event('change'));
    expect(appSettings).toMatchObject({ player1Model: 'haiku', player2Model: 'sonnet', commentatorModel: 'claude-opus-4-8', trainingModel: 'haiku' });
});

it('lets the commentator save tokens or speak all the time (SNKR-125)', () => {
    const box = [...document.querySelectorAll('label')].find(each => each.textContent === 'Save tokens')!.querySelector('input')!;
    expect(box.checked).toBe(true);
    box.click();
    expect(appSettings.saveTokens).toBe(false);
});

it('installs the newer version it has found (SNKR-186)', async () => {
    Object.assign(updates, { possible: true, state: 'idle', release: null, error: null });
    answers.update_latest = () => ({ version: '0.2.0', page: '', newer: true });
    const install = vi.fn(() => new Promise(() => undefined));
    answers.update_install = install;
    await nextTick();
    expect(button('Install')).toBeUndefined();
    button('Check now')!.click();
    await settle();
    expect(document.body.textContent).toContain('There is a new version: 0.2.0');
    button('Install')!.click();
    await settle();
    expect(install).toHaveBeenCalledOnce();
    expect(button('Install')!.disabled).toBe(true);
    expect(document.body.textContent).toContain('Downloading and checking the new version…');
    Object.assign(updates, { possible: false, state: 'idle', release: null });
});

it('says what is wrong with the file shown, and finds Claude by itself again', async () => {
    button('Choose the file…')!.click();
    await settle();
    await settle();
    expect(appSettings.program).toBe('C:\\wrong.exe');
    expect(document.body.textContent).toContain('There is no file C:\\wrong.exe');
    // the models chosen stay, there are only none to choose from
    expect([...document.querySelectorAll('select')].map(each => [each.disabled, each.value])).toEqual(Array.from({ length: 4 }, () => [true, 'sonnet']));

    button('Find it yourself')!.click();
    await settle();
    await settle();
    expect(appSettings.program).toBeNull();
    expect(document.body.textContent).toContain('Claude Code 2.1.352');
});
