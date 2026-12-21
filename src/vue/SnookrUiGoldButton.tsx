import { defineComponent } from 'vue';
import type { PropType } from 'vue';

/**
 * Main action button (gold); size and font size come from the caller's class.
 */
export const SnookrUiGoldButton = defineComponent({
    name: 'SnookrUiGoldButton',
    props: {
        disabled: Boolean,
        onClick: { type: Function as PropType<() => void>, required: true },
    },
    setup(props, { slots }) {
        return () => (
            <button type="button" class="snookr-ui-gold-button" disabled={props.disabled} onClick={() => props.onClick()}>
                {slots.default?.()}
            </button>
        );
    },
});
