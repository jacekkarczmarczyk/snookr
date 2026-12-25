// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ inApp: true, asked: [] as boolean[] }));

vi.mock('@tauri-apps/api/core', () => ({
    isTauri: () => app.inApp,
    invoke: (command: string, { on }: { on: boolean }) => {
        expect(command).toBe('window_full_screen');
        app.asked.push(on);
        return Promise.resolve();
    },
}));

/** The page loaded anew */
async function open() {
    vi.resetModules();
    const { initFullScreen } = await import('./fullScreen');
    const { SnookrUiFullScreenButton } = await import('./SnookrUiFullScreenButton');
    initFullScreen();
    await flushPromises();
    return mount(SnookrUiFullScreenButton);
}

describe('the button of the full screen', () => {
    const listeners: [string, EventListenerOrEventListenerObject][] = [];

    beforeEach(() => {
        app.inApp = true;
        app.asked = [];
        localStorage.clear();
        const add = window.addEventListener.bind(window);
        vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject) => {
            listeners.push([type, listener]);
            add(type, listener);
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        listeners.splice(0).forEach(([type, listener]) => window.removeEventListener(type, listener));
    });

    it('changes the window of the app there and back, as F11 does', async () => {
        const wrapper = await open();
        await wrapper.get('button').trigger('click');
        await flushPromises();
        expect(app.asked).toEqual([true]);
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F11' }));
        await flushPromises();
        expect(app.asked).toEqual([true, false]);
    });

    it('opens the app as it was left', async () => {
        const wrapper = await open();
        await wrapper.get('button').trigger('click');
        await flushPromises();
        app.asked = [];
        await open();
        expect(app.asked).toEqual([true]);
    });

    it('is not there in a browser that does not let a page do it', async () => {
        app.inApp = false;
        const wrapper = await open();
        expect(wrapper.find('button').exists()).toBe(false);
    });
});
