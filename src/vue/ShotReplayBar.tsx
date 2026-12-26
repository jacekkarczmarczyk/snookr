import { defineComponent, onBeforeUnmount, onMounted } from 'vue';
import type { PropType } from 'vue';
import type { ReplaySlowdown } from '../match/displaySettings';
import { displaySettings, REPLAY_SLOWDOWNS } from '../match/displaySettings';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';
import { CloseButton } from './DialogTitle';

/** On the button that plays the last shot, or the shots of a training, again */
export const replayIcon = () => (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M5 12a7 7 0 1 0 2.4-5.3" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
        <path d="M4.5 3.5v5h5z" fill="currentColor" />
        <path d="M10 9v6l5-3z" fill="currentColor" />
    </svg>
);

/**
 * Over the top of the table while the last shot (SNKR-163) or the shots of a training are played again: a click on how many
 * times slower plays it from the start (remembered for the next time), it can be paused, and in a training another shot picked.
 * Stays when all is played, till the × or Esc (SNKR-239).
 */
export const ShotReplayBar = defineComponent({
    name: 'ShotReplayBar',
    props: {
        /** Which of the shots of a training is played, from 1; left out: a replay of one shot */
        shots: { type: Object as PropType<{ shot: number; of: number }>, default: undefined },
        /** Not all is played yet */
        playing: Boolean,
        paused: Boolean,
        onPause: { type: Function as PropType<(paused: boolean) => void>, required: true },
        /** The shot before this one, or the next one; only with shots */
        onStep: { type: Function as PropType<(by: -1 | 1) => void>, default: undefined },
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

        const play = (slowdown: ReplaySlowdown): void => {
            displaySettings.replaySlowdown = slowdown;
            props.onReplay();
        };

        /** To another shot: a triangle with a bar */
        const step = (by: -1 | 1, words: string, possible: boolean) => props.shots && (
            <button type="button" class="snookr-ui-replay__icon" title={words} aria-label={words} disabled={!possible} onClick={() => props.onStep?.(by)}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d={by < 0 ? 'M5 5h3v14H5zM20 5v14L9 12z' : 'M16 5h3v14h-3zM4 5v14l11-7z'} /></svg>
            </button>
        );

        return () => {
            const { shotReplay, replay, training } = texts().ui;
            const { shot, of } = props.shots ?? { shot: 1, of: 1 };
            const pause = props.paused ? replay.resume : replay.pause;
            return (
                <aside class="snookr-ui-replay" role="status">
                    <Bar class="snookr-ui-replay__panel is-shots">
                        <div class="snookr-ui-replay__row">
                            {step(-1, shotReplay.previous, shot > 1)}
                            <span class="snookr-ui-replay__title snookr-ui-gold">{props.shots ? training.replayed(props.shots) : shotReplay.title}</span>
                            {step(1, shotReplay.next, shot < of)}
                            <CloseButton onClose={props.onStop} />
                        </div>
                        <div class="snookr-ui-replay__row">
                            <button type="button" class="snookr-ui-replay__icon" title={pause} aria-label={pause} disabled={!props.playing} onClick={() => props.onPause(!props.paused)}>
                                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d={props.paused ? 'M6 4v16l14-8z' : 'M6 4h4v16H6zM14 4h4v16h-4z'} /></svg>
                            </button>
                            <span>{shotReplay.play}</span>
                            <div class={['snookr-ui-replay__speeds', props.playing && !props.paused && 'is-playing']}>
                                {REPLAY_SLOWDOWNS.map(times => (
                                    <button key={times} type="button" title={shotReplay.slowdown(times)} aria-label={shotReplay.slowdown(times)} aria-pressed={props.playing && displaySettings.replaySlowdown === times} onClick={() => play(times)}>
                                        {times}×
                                    </button>
                                ))}
                            </div>
                        </div>
                    </Bar>
                </aside>
            );
        };
    },
});
