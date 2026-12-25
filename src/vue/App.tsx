import { defineComponent, inject } from 'vue';
import { RouterView } from 'vue-router';
import { CLAUDE_API } from '../claude/claudeView';
import { appSettingsDialog, AppSettingsDialog } from './AppSettingsDialog';
import { ReplayBar } from './ReplayBar';

/**
 * The view of the address: the welcome screen or a game (see router.ts); where the games are recorded also the replay of
 * the records (Ctrl+O).
 */
export const App = defineComponent({
    name: 'App',
    setup() {
        const api = inject(CLAUDE_API, null);
        return () => (
            <div class="snookr-ui-app">
                <RouterView />
                {api && <ReplayBar />}
                {appSettingsDialog.open && <AppSettingsDialog />}
            </div>
        );
    },
});
