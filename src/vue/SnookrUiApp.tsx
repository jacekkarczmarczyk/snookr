import { defineComponent } from 'vue';
import { RouterView } from 'vue-router';
import { SnookrUiReplay } from './SnookrUiReplay';

/**
 * The view of the address: the welcome screen or a game (see router.ts); in the dev build also the replay of the
 * records (Ctrl+O).
 */
export const SnookrUiApp = defineComponent({
    name: 'SnookrUiApp',
    setup() {
        return () => (
            <div class="snookr-ui-app">
                <RouterView />
                {import.meta.env.DEV && <SnookrUiReplay />}
            </div>
        );
    },
});
