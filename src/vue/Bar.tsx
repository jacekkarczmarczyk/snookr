import { defineComponent } from 'vue';

/**
 * Dark TV style panel with a gold frame (score board, welcome screen, match result). Size, radius and shadow come
 * from the caller (class, --snookr-bar-radius, --snookr-bar-shadow).
 */
export const Bar = defineComponent({
    name: 'Bar',
    setup(_, { slots }) {
        return () => <div class="snookr-ui-bar">{slots.default?.()}</div>;
    },
});
