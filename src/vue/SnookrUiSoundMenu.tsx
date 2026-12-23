import { defineComponent, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { soundSettings } from '../classes/soundSettings';
import { claudeView, setVoice } from '../claude/claudeView';
import { commentatorVoice, voiceLabel, voicesOf } from '../claude/commentatorVoice';
import { getLocale, texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiRoundButton } from './SnookrUiRoundButton';

/**
 * The button of the sound with its settings in a dialog over the table: the sound of the game on or off, and the
 * murmur of the hall (SNKR-131), the crowd (the applause, the groan) and the commentator, each on or off with its volume
 * (SNKR-83). Escape, the backdrop or the button close it.
 */
export const SnookrUiSoundMenu = defineComponent({
    name: 'SnookrUiSoundMenu',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const open = ref(false);
        const dialog = ref<HTMLDialogElement | null>(null);
        /** The voices of the browser in the language of the page (read when the dialog opens and again when they come: they come late) */
        const voices = ref<{ name: string; lang: string }[]>([]);
        const readVoices = (): void => {
            voices.value = typeof speechSynthesis === 'undefined' ? [] : voicesOf(speechSynthesis.getVoices(), getLocale()).map(({ name, lang }) => ({ name, lang }));
        };
        if (typeof speechSynthesis !== 'undefined') {
            onMounted(() => speechSynthesis.addEventListener('voiceschanged', readVoices));
            onBeforeUnmount(() => speechSynthesis.removeEventListener('voiceschanged', readVoices));
        }
        const show = async (): Promise<void> => {
            readVoices();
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
                    <SnookrUiRoundButton title={ui.sound.title} dimmed={muted} onClick={() => void show()}>
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                            <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
                            {muted
                                ? <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
                                : <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />}
                        </svg>
                    </SnookrUiRoundButton>
                    {open.value && (
                        <dialog
                            ref={dialog}
                            class="snookr-ui-choice"
                            aria-label={ui.sound.title}
                            onClose={() => open.value = false}
                            // a click on the backdrop (the dialog itself, outside of its panel) closes it
                            onClick={(event: MouseEvent) => event.target === dialog.value && close()}
                        >
                            <SnookrUiBar class="snookr-ui-choice__panel">
                                <div class="snookr-ui-choice__title snookr-ui-gold">{ui.sound.title}</div>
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
                                        {voices.value.length > 0 && (
                                            <label class="snookr-ui-sound-menu__voice">
                                                <span>{ui.sound.voice}</span>
                                                <select
                                                    value={commentatorVoice(voices.value, getLocale(), claudeView.voice)?.name}
                                                    disabled={!soundSettings.commentator}
                                                    onChange={(event: Event) => setVoice((event.target as HTMLSelectElement).value)}
                                                >
                                                    {voices.value.map(voice => <option key={voice.name} value={voice.name}>{voiceLabel(voice.name)}</option>)}
                                                </select>
                                            </label>
                                        )}
                                    </fieldset>
                                </div>
                                <div class="snookr-ui-choice__options">
                                    <button type="button" class="snookr-ui-choice__option snookr-ui-sound-menu__close" onClick={close}>{ui.sound.close}</button>
                                </div>
                            </SnookrUiBar>
                        </dialog>
                    )}
                </div>
            );
        };
    },
});
