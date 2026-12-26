import { defineComponent, onBeforeUnmount, onMounted } from 'vue';
import type { PropType } from 'vue';
import { displaySettings } from '../match/displaySettings';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';

/** On the button that plays the last shot, or the shots of a training, again */
export const replayIcon = () => (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M5 12a7 7 0 1 0 2.4-5.3" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
        <path d="M4.5 3.5v5h5z" fill="currentColor" />
        <path d="M10 9v6l5-3z" fill="currentColor" />
    </svg>
);

/**
 * Over the top of the table while the last shot is played again (SNKR-163): slow motion or the normal speed (the shot
 * begins anew; remembered for the next one) and the end, also with Esc.
 */
export const ShotReplayBar = defineComponent({
    name: 'ShotReplayBar',
    props: {
        /** Left out: a replay of one shot */
        title: { type: String, default: undefined },
        /** From its start */
        onReplay: { type: Function as PropType<() => void>, required: true },
        onStop: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const keydown = (event: KeyboardEvent): void => {
            if (event.code === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                props.onStop();
            }
        };
        onMounted(() => window.addEventListener('keydown', keydown, true));
        onBeforeUnmount(() => window.removeEventListener('keydown', keydown, true));

        const changeSpeed = (): void => {
            displaySettings.slowReplay = !displaySettings.slowReplay;
            props.onReplay();
        };

        return () => {
            const { shotReplay, replay } = texts().ui;
            return (
                <aside class="snookr-ui-replay" role="status">
                    <Bar class="snookr-ui-replay__panel">
                        <div class="snookr-ui-replay__row">
                            <span class="snookr-ui-replay__title snookr-ui-gold">{props.title ?? shotReplay.title}</span>
                            <button type="button" class="snookr-ui-gold-button snookr-ui-replay__button" onClick={changeSpeed}>
                                {displaySettings.slowReplay ? shotReplay.normal : shotReplay.slow}
                            </button>
                            <button type="button" class="snookr-ui-replay__stop" onClick={() => props.onStop()}>■ {replay.stop}</button>
                        </div>
                        <p class="snookr-ui-replay__keys">{shotReplay.keys}</p>
                    </Bar>
                </aside>
            );
        };
    },
});
