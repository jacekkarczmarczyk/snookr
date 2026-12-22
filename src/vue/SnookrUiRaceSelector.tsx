import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { texts } from '../texts/i18n';

/**
 * Race to N: label, big number and a row of frame dots; clicking the n-th dot sets n.
 */
export const SnookrUiRaceSelector = defineComponent({
    name: 'SnookrUiRaceSelector',
    props: {
        value: { type: Number, required: true },
        max: { type: Number, required: true },
        onSelect: { type: Function as PropType<(value: number) => void>, required: true },
    },
    setup(props) {
        return () => (
            <div class="snookr-ui-race-selector">
                <span class="snookr-ui-race-selector__label">{texts().ui.raceTo}</span>
                <b class="snookr-ui-race-selector__number">{props.value}</b>
                <div class="snookr-ui-race-selector__dots">
                    {Array.from({ length: props.max }, (_, i) => i + 1).map(n => (
                        <button
                            type="button"
                            class={{ 'is-on': n <= props.value }}
                            aria-label={`${texts().ui.raceTo} ${n}`}
                            onClick={() => props.onSelect(n)}
                        />
                    ))}
                </div>
            </div>
        );
    },
});
