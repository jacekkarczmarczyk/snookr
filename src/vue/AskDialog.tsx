import { defineComponent, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import type { AskedShot } from '../match/gameState';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';
import { closeOnBackdrop } from './closeOnBackdrop';
import { DialogTitle } from './DialogTitle';

/** The longest words for Claude */
const MAX_NOTE = 500;

/**
 * Before a shot asked of Claude is sent (SNKR-237): what else it is to know, in words. Ctrl+Enter sends it, also without any;
 * Escape, the backdrop and the × go back to the table, the words stay for the next time.
 */
export const AskDialog = defineComponent({
    name: 'AskDialog',
    props: {
        asked: { type: Object as PropType<AskedShot>, required: true },
        onSend: { type: Function as PropType<() => void>, required: true },
        onClose: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);
        const words = ref<HTMLTextAreaElement | null>(null);

        onMounted(() => {
            dialog.value?.showModal();
            words.value?.focus();
        });

        const keydown = (event: KeyboardEvent): void => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                props.onSend();
            }
        };

        return () => {
            const { training } = texts().ui;
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice"
                    aria-label={training.noteTitle}
                    onClose={() => props.onClose()}
                    {...closeOnBackdrop(props.onClose)}
                >
                    <Bar class="snookr-ui-choice__panel">
                        <DialogTitle title={training.noteTitle} onClose={props.onClose} />
                        <div class="snookr-ui-ask">
                            <textarea
                                ref={words}
                                rows="4"
                                maxlength={MAX_NOTE}
                                value={props.asked.note}
                                placeholder={training.notePlaceholder}
                                aria-label={training.noteTitle}
                                onInput={(event: Event) => props.asked.note = (event.target as HTMLTextAreaElement).value}
                                onKeydown={keydown}
                            />
                            <small>{training.noteHint}</small>
                            <button type="button" class="snookr-ui-choice__option" onClick={() => props.onSend()}>{training.askSend}</button>
                        </div>
                    </Bar>
                </dialog>
            );
        };
    },
});
