import { defineComponent } from 'vue';
import type { PropType } from 'vue';

/**
 * Small round icon button (sound, menu); the icon is the default slot.
 */
export const SnookrUiRoundButton = defineComponent({
    name: 'SnookrUiRoundButton',
    props: {
        title: { type: String, required: true },
        /** Grey icon, e.g. the sound is off */
        dimmed: Boolean,
        onClick: { type: Function as PropType<() => void>, required: true },
    },
    setup(props, { slots }) {
        return () => (
            <button
                type="button"
                class={['snookr-ui-round-button', { 'snookr-ui-round-button--dimmed': props.dimmed }]}
                title={props.title}
                onClick={() => props.onClick()}
            >
                {slots.default?.()}
            </button>
        );
    },
});
