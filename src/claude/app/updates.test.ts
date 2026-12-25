import { invoke } from '@tauri-apps/api/core';
import { beforeEach, expect, it, vi } from 'vitest';
import { appSettings, validSettings } from './appSettings';
import { checkUpdates, hideUpdate, installUpdate, startUpdates, updates } from './updates';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const release = (version: string, newer = true) => ({ version, page: '', notes: '- one', newer });
let answers: Record<string, () => unknown>;
let asked: string[];

beforeEach(() => {
    asked = [];
    answers = {
        app_info: () => ({ version: '0.1.0', updates: true }),
        update_latest: () => release('0.2.0'),
        update_notes: () => release('0.1.0', false),
        update_install: () => undefined,
    };
    Object.assign(appSettings, validSettings(null));
    Object.assign(updates, { state: 'idle', release: null, news: null, error: null });
    vi.mocked(invoke).mockImplementation(command => {
        asked.push(command);
        return Promise.resolve().then(() => answers[command]());
    });
});

it('checks once a day, but shows a newer version known already on every start (SNKR-186)', async () => {
    await startUpdates();
    expect(updates.release?.version).toBe('0.2.0');

    asked = [];
    await startUpdates();
    expect(asked).toEqual(['app_info', 'update_latest']);

    answers.update_latest = () => release('0.1.0', false);
    await startUpdates();
    expect(updates).toMatchObject({ release: null, state: 'current' });
    asked = [];
    await startUpdates();
    expect(asked).toEqual(['app_info']);

    appSettings.updateChecked = Date.now() - 25 * 60 * 60 * 1000;
    await startUpdates();
    expect(asked).toContain('update_latest');
});

it('does not check when the player does not want it, nor in the version for development', async () => {
    appSettings.updateCheck = false;
    await startUpdates();
    appSettings.updateCheck = true;
    answers.app_info = () => ({ version: '0.1.0', updates: false });
    await startUpdates();
    expect(asked).toEqual(['app_info', 'app_info']);
});

it('hides a version until a newer one comes or the player asks', async () => {
    await startUpdates();
    hideUpdate();
    await startUpdates();
    expect(updates.release).toBeNull();
    await checkUpdates(true);
    expect(updates.release?.version).toBe('0.2.0');
    hideUpdate();
    answers.update_latest = () => release('0.3.0');
    await checkUpdates(false);
    expect(updates.release?.version).toBe('0.3.0');
});

it('says what is new once after an update, not after the installation', async () => {
    await startUpdates();
    expect(updates.news).toBeNull();
    answers.app_info = () => ({ version: '0.2.0', updates: true });
    answers.update_notes = () => release('0.2.0', false);
    await startUpdates();
    expect(updates.news?.version).toBe('0.2.0');
    updates.news = null;
    await startUpdates();
    expect(updates.news).toBeNull();
});

it('says what went wrong only when the player asked for it', async () => {
    answers.update_latest = () => {
        throw new Error('no connection');
    };
    await checkUpdates(false);
    expect(updates.error).toBeNull();
    await checkUpdates(true);
    expect(updates.error).toContain('no connection');

    answers.update_install = () => {
        throw 'checksum' as unknown as Error;
    };
    await installUpdate();
    expect(updates).toMatchObject({ state: 'idle', error: 'checksum' });
});
