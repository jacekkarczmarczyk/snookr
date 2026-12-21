import { defineComponent } from 'vue';
import { RouterView } from 'vue-router';

/**
 * The view of the address: the welcome screen or a game (see router.ts).
 */
export const SnookrUiApp = defineComponent({
    name: 'SnookrUiApp',
    setup() {
        return () => (
            <div class="snookr-ui-app">
                <RouterView />
            </div>
        );
    },
});
