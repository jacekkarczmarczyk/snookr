import { defineComponent, inject } from 'vue';
import { RouterView } from 'vue-router';
import { CLAUDE_API } from '../claude/claudeView';
import { appSettingsDialog, SnookrUiAppSettings } from './SnookrUiAppSettings';
import { SnookrUiReplay } from './SnookrUiReplay';

/**
 * The view of the address: the welcome screen or a game (see router.ts); where the games are recorded also the replay of
 * the records (Ctrl+O).
 */
export const SnookrUiApp = defineComponent({
    name: 'SnookrUiApp',
    setup() {
        const api = inject(CLAUDE_API, null);
        return () => (
            <div class="snookr-ui-app">
                <RouterView />
                {api && <SnookrUiReplay />}
                {appSettingsDialog.open && <SnookrUiAppSettings />}
            </div>
        );
    },
});
