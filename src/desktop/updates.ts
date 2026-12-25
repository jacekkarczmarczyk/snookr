import { invoke } from '@tauri-apps/api/core';
import { reactive } from 'vue';
import { appSettings } from './appSettings';

/** A release as src-tauri/src/update.rs tells it */
export interface Release {
    version: string;
    page: string;
    /** What is new, in Markdown: headings and lists */
    notes: string;
    newer: boolean;
}

/** The check by itself: so often (ms) */
const CHECK_TIME = 24 * 60 * 60 * 1000;

/** The version of the app and the newer one (SNKR-186) */
export const updates = reactive({
    version: '',
    /** The version for development is not updated */
    possible: false,
    state: 'idle' as 'idle' | 'checking' | 'current' | 'installing',
    /** A newer release to be shown */
    release: null as Release | null,
    /** The release this version came with, shown once after the update */
    news: null as Release | null,
    error: null as string | null,
});

/**
 * @param asked by the player: also a version hidden before is shown, and what went wrong
 */
export async function checkUpdates(asked: boolean): Promise<void> {
    if (updates.state === 'checking' || updates.state === 'installing') {
        return;
    }
    updates.state = 'checking';
    updates.error = null;
    try {
        const release = await invoke<Release | null>('update_latest');
        appSettings.updateChecked = Date.now();
        appSettings.updateWaits = release?.newer ?? false;
        updates.release = release?.newer && (asked || release.version !== appSettings.updateHidden) ? release : null;
        updates.state = release?.newer ? 'idle' : 'current';
    } catch (error) {
        updates.state = 'idle';
        updates.error = asked ? String(error) : null;
    }
}

/** Downloads and starts the installer; the app closes and comes back in the new version */
export async function installUpdate(): Promise<void> {
    updates.state = 'installing';
    updates.error = null;
    try {
        await invoke('update_install');
    } catch (error) {
        updates.state = 'idle';
        updates.error = String(error);
    }
}

/** Not shown by itself any more, until a still newer one */
export function hideUpdate(): void {
    appSettings.updateHidden = updates.release?.version ?? null;
    updates.release = null;
}

/** When the app starts: what is new after an update, and the check when it is time for it */
export async function startUpdates(): Promise<void> {
    const { version, updates: possible } = await invoke<{ version: string; updates: boolean }>('app_info');
    Object.assign(updates, { version, possible });
    const { lastVersion } = appSettings;
    appSettings.lastVersion = version;
    if (!possible) {
        return;
    }
    if (lastVersion !== null && lastVersion !== version) {
        updates.news = await invoke<Release | null>('update_notes').catch(() => null);
    }
    // a newer one known already is shown on every start
    if (appSettings.updateCheck && (appSettings.updateWaits || Date.now() - appSettings.updateChecked > CHECK_TIME)) {
        await checkUpdates(false);
    }
}
