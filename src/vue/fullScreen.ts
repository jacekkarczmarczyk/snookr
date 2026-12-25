import { invoke, isTauri } from '@tauri-apps/api/core';
import { reactive } from 'vue';

/** Whether the window of the app was over the whole screen when last used; in a browser the page may not start so */
export const FULL_SCREEN_STORAGE_KEY = 'snookr.fullScreen';

/** The game over the whole screen (SNKR-188): the window of the desktop app, or the page in a browser */
export const fullScreen = reactive({
    on: false,
    /** Neither the app nor a browser that lets a page do it */
    available: false,
});

async function setWindow(on: boolean): Promise<void> {
    await invoke('window_full_screen', { on });
    fullScreen.on = on;
    try {
        localStorage.setItem(FULL_SCREEN_STORAGE_KEY, on ? '1' : '0');
    } catch {
        // storage not available - the window opens as always
    }
}

export async function toggleFullScreen(): Promise<void> {
    if (isTauri()) {
        await setWindow(!fullScreen.on);
    } else if (document.fullscreenElement) {
        await document.exitFullscreen();
    } else {
        await document.documentElement.requestFullscreen();
    }
}

/** F11 of the window (a browser has its own), and the app opens as it was left */
export function initFullScreen(): void {
    if (!isTauri()) {
        fullScreen.available = document.fullscreenEnabled;
        document.addEventListener('fullscreenchange', () => fullScreen.on = document.fullscreenElement !== null);
        return;
    }
    fullScreen.available = true;
    window.addEventListener('keydown', event => {
        if (event.code === 'F11') {
            event.preventDefault();
            if (!event.repeat) {
                void toggleFullScreen();
            }
        }
    });
    if (localStorage.getItem(FULL_SCREEN_STORAGE_KEY) === '1') {
        void setWindow(true);
    }
}
