import { defineComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import { COMMENTATORS, partnersOf } from '../commentary/commentators';
import type { Commentator, CommentatorChoice } from '../commentary/commentators';
import { castNow, commentatorChoices } from '../commentary/commentatorSettings';
import { commentatorVoice, voiceLabel, voicesOf } from '../commentary/commentatorVoice';
import { getLocale, LOCALES, texts } from '../texts/i18n';
import { Bar } from './Bar';
import { DialogTitle } from './DialogTitle';

/**
 * Who commentates (SNKR-173): one or two, each with its voice, and whether the first one draws on the table. It counts at
 * once, also during the match. Escape, the backdrop or the × close it.
 */
export const CommentatorsDialog = defineComponent({
    name: 'CommentatorsDialog',
    emits: ['close'],
    setup(_props, { emit }) {
        const dialog = ref<HTMLDialogElement | null>(null);
        /** The voices of the browser; they come late */
        const voices = ref<{ name: string; lang: string }[]>([]);
        const readVoices = (): void => {
            voices.value = typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices().map(({ name, lang }) => ({ name, lang }));
        };
        onMounted(() => {
            readVoices();
            dialog.value?.showModal();
        });
        if (typeof speechSynthesis !== 'undefined') {
            onMounted(() => speechSynthesis.addEventListener('voiceschanged', readVoices));
            onBeforeUnmount(() => speechSynthesis.removeEventListener('voiceschanged', readVoices));
        }

        const value = (event: Event): string => (event.target as HTMLSelectElement).value;
        const option = ({ id, name, about }: Commentator) => <option key={id} value={id}>{`${name} – ${about[getLocale()]}`}</option>;

        const person = (label: string, choice: CommentatorChoice, index: 0 | 1, among: readonly Commentator[]) => {
            const { who } = castNow();
            const { commentator, voice } = who[index];
            const { commentators } = texts().ui;
            const languages = LOCALES.filter(locale => among.some(({ language }) => language === locale));
            const [first, second] = who.map(each => ({ language: each.commentator.language, voice: each.commentator.voice, chosen: null }));
            const suited = index === 0
                ? commentatorVoice(voices.value, first)
                : commentatorVoice(voices.value, second, commentatorVoice(voices.value, { ...first, chosen: who[0].voice }));
            const ofLanguage = voicesOf(voices.value, commentator.language);
            return (
                <fieldset class="snookr-ui-sound-menu__group">
                    <label class="snookr-ui-sound-menu__voice">
                        <span>{label}</span>
                        <select
                            value={commentator.id}
                            onChange={(event: Event) => {
                                choice.id = value(event);
                                // it was the voice of somebody else
                                choice.voice = null;
                            }}
                        >
                            {languages.length > 1
                                ? languages.map(locale => (
                                    <optgroup key={locale} label={commentators.languages[locale]}>
                                        {among.filter(({ language }) => language === locale).map(option)}
                                    </optgroup>
                                ))
                                : among.map(option)}
                        </select>
                    </label>
                    {ofLanguage.length > 0 && (
                        <label class="snookr-ui-sound-menu__voice">
                            <span>{commentators.voice}</span>
                            <select
                                value={ofLanguage.some(({ name }) => name === voice) ? voice! : ''}
                                onChange={(event: Event) => {
                                    // the usual one is chosen now by its voice
                                    choice.id = commentator.id;
                                    choice.voice = value(event) || null;
                                }}
                            >
                                <option value="">{commentators.suited(voiceLabel(suited!.name))}</option>
                                {ofLanguage.map(({ name }) => <option key={name} value={name}>{voiceLabel(name)}</option>)}
                            </select>
                        </label>
                    )}
                </fieldset>
            );
        };

        return () => {
            const { commentators } = texts().ui;
            const { two, first, second, draws } = commentatorChoices;
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice"
                    aria-label={commentators.title}
                    onClose={() => emit('close')}
                    // a click on the backdrop (the dialog itself, outside of its panel) closes it
                    onClick={(event: MouseEvent) => event.target === dialog.value && dialog.value?.close()}
                >
                    <Bar class="snookr-ui-choice__panel">
                        <DialogTitle title={commentators.title} onClose={() => dialog.value?.close()} />
                        <div class="snookr-ui-sound-menu__body snookr-ui-commentators">
                            <label class="snookr-ui-sound-menu__voice">
                                <span>{commentators.howMany}</span>
                                <select value={two ? '2' : '1'} onChange={(event: Event) => commentatorChoices.two = value(event) === '2'}>
                                    <option value="1">{commentators.one}</option>
                                    <option value="2">{commentators.two}</option>
                                </select>
                            </label>
                            {person(commentators.first, first, 0, COMMENTATORS)}
                            {two && person(commentators.second, second, 1, partnersOf(castNow().who[0].commentator))}
                            <div class="snookr-ui-sound-menu__row">
                                <label>
                                    <input type="checkbox" checked={draws} onChange={(event: Event) => commentatorChoices.draws = (event.target as HTMLInputElement).checked} />
                                    {commentators.draws}
                                </label>
                            </div>
                        </div>
                    </Bar>
                </dialog>
            );
        };
    },
});
