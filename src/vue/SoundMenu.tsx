import { defineComponent, nextTick, ref } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../match/gameState';
import { soundSettings } from '../sound/soundSettings';
import { castNow } from '../commentary/commentatorSettings';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';
import { CommentatorsDialog } from './CommentatorsDialog';
import { DialogTitle } from './DialogTitle';
import { RoundButton } from './RoundButton';

/** The loudspeaker, crossed when nothing is heard */
export const soundIcon = (muted: boolean) => (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {muted
            ? <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
            : <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />}
    </svg>
);

/**
 * The button of the sound with its settings in a dialog over the table: the sound of the game on or off, and the
 * murmur of the hall (SNKR-131), the crowd (the applause, the groan) and the commentator, each on or off with its volume
 * (SNKR-83); who commentates is chosen in a dialog of its own (SNKR-173). Escape, the backdrop or the × close it.
 */
export const SoundMenu = defineComponent({
    name: 'SoundMenu',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const open = ref(false);
        const dialog = ref<HTMLDialogElement | null>(null);
        const choosing = ref(false);
        const show = async (): Promise<void> => {
            open.value = true;
            await nextTick();
            dialog.value?.showModal();
        };
        const close = (): void => {
            dialog.value?.close();
            open.value = false;
        };

        const row = (label: string, on: 'murmur' | 'crowd' | 'commentator', volume: `${typeof on}Volume`) => (
            <div class="snookr-ui-sound-menu__row">
                <label>
                    <input type="checkbox" checked={soundSettings[on]} onChange={(event: Event) => soundSettings[on] = (event.target as HTMLInputElement).checked} />
                    {label}
                </label>
                <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(soundSettings[volume] * 100)}
                    disabled={!soundSettings[on]}
                    aria-label={label}
                    onInput={(event: Event) => soundSettings[volume] = Number((event.target as HTMLInputElement).value) / 100}
                />
            </div>
        );

        return () => {
            const { muted } = props.gameState;
            const { ui } = texts();
            return (
                <div class="snookr-ui-sound-menu">
                    <RoundButton title={ui.sound.title} dimmed={muted} onClick={() => void show()}>
                        {soundIcon(muted)}
                    </RoundButton>
                    {open.value && (
                        <dialog
                            ref={dialog}
                            class="snookr-ui-choice"
                            aria-label={ui.sound.title}
                            onClose={() => open.value = false}
                            // a click on the backdrop (the dialog itself, outside of its panel) closes it
                            onClick={(event: MouseEvent) => event.target === dialog.value && close()}
                        >
                            <Bar class="snookr-ui-choice__panel">
                                <DialogTitle title={ui.sound.title} onClose={close} />
                                <div class="snookr-ui-sound-menu__body">
                                    <div class="snookr-ui-sound-menu__row">
                                        <label>
                                            <input type="checkbox" checked={!muted} onChange={(event: Event) => props.gameState.muted = !(event.target as HTMLInputElement).checked} />
                                            {ui.sound.all}
                                        </label>
                                    </div>
                                    <fieldset class="snookr-ui-sound-menu__group" disabled={muted}>
                                        {row(ui.sound.murmur, 'murmur', 'murmurVolume')}
                                        {row(ui.sound.crowd, 'crowd', 'crowdVolume')}
                                        {row(ui.sound.commentator, 'commentator', 'commentatorVolume')}
                                        <button
                                            type="button"
                                            class="snookr-ui-choice__option snookr-ui-sound-menu__commentators"
                                            disabled={!soundSettings.commentator}
                                            title={ui.commentators.title}
                                            onClick={() => choosing.value = true}
                                        >
                                            {castNow().who.map(({ commentator }) => commentator.name).join(ui.commentators.and)}
                                        </button>
                                    </fieldset>
                                </div>
                            </Bar>
                        </dialog>
                    )}
                    {choosing.value && <CommentatorsDialog onClose={() => choosing.value = false} />}
                </div>
            );
        };
    },
});
