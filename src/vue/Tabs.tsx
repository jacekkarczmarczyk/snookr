import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { Bar } from './Bar';

export interface Tab {
    value: string;
    label: string;
}

/**
 * Tabs in a TV bar, the active one gold; size and font size come from the caller's class.
 */
export const Tabs = defineComponent({
    name: 'Tabs',
    props: {
        tabs: { type: Array as PropType<Tab[]>, required: true },
        value: { type: String, required: true },
        onSelect: { type: Function as PropType<(value: string) => void>, required: true },
    },
    setup(props) {
        return () => (
            <Bar class="snookr-ui-tabs">
                {props.tabs.map(tab => (
                    <button type="button" class={{ 'is-active': props.value === tab.value }} onClick={() => props.onSelect(tab.value)}>
                        {tab.label}
                    </button>
                ))}
            </Bar>
        );
    },
});
