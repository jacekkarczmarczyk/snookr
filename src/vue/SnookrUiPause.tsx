import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';

/** The game is paused (SNKR-153): a card over the top of the table, the balls stay in sight */
export const SnookrUiPause = defineComponent({
    name: 'SnookrUiPause',
    props: {
        onResume: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => {
            const { pause } = texts().ui;
            return (
                <aside class="snookr-ui-replay" role="status">
                    <SnookrUiBar class="snookr-ui-replay__panel">
                        <div class="snookr-ui-replay__row">
                            <span class="snookr-ui-replay__title snookr-ui-gold">❚❚ {pause.title}</span>
                            <span class="snookr-ui-replay__note">{pause.note}</span>
                            <button type="button" class="snookr-ui-gold-button snookr-ui-replay__button" onClick={() => props.onResume()}>▶ {pause.resume}</button>
                        </div>
                    </SnookrUiBar>
                </aside>
            );
        };
    },
});
