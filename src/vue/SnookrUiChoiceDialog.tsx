import { defineComponent, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import type { SnookrChoice } from '../classes/SnookrController';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';

/**
 * Question over the table with one button per answer: a modal <dialog>, the table stays visible through the light
 * backdrop. An answer is required, so Escape does not close it.
 */
export const SnookrUiChoiceDialog = defineComponent({
    name: 'SnookrUiChoiceDialog',
    props: {
        choice: { type: Object as PropType<SnookrChoice>, required: true },
        /** The name of Claude who answers this question: the buttons are off and wait for it (null: the people answer) */
        waitingFor: { type: String as PropType<string | null>, default: null },
        onSelect: { type: Function as PropType<(index: number) => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);

        onMounted(() => dialog.value?.showModal());

        // the number shown at an option (1-9, also on the numeric keypad) chooses it
        const onKeydown = (event: KeyboardEvent): void => {
            const index = Number(event.key) - 1;
            if (/^[1-9]$/.test(event.key) && index < props.choice.options.length && props.waitingFor === null) {
                event.preventDefault();
                props.onSelect(index);
            }
        };

        return () => (
            <dialog
                ref={dialog}
                class="snookr-ui-choice"
                aria-label={props.choice.title}
                onCancel={(event: Event) => event.preventDefault()}
                onKeydown={onKeydown}
            >
                <SnookrUiBar class="snookr-ui-choice__panel">
                    <div class="snookr-ui-choice__title snookr-ui-gold">{props.choice.title}</div>
                    {props.choice.description && <div class="snookr-ui-choice__description">{props.choice.description}</div>}
                    <div class="snookr-ui-choice__options">
                        {props.choice.options.map((option, index) => (
                            <button type="button" class="snookr-ui-choice__option" disabled={props.waitingFor !== null} onClick={() => props.onSelect(index)}>
                                <span class="snookr-ui-choice__number">{index + 1}</span>
                                {option}
                            </button>
                        ))}
                    </div>
                    {props.waitingFor !== null && <div class="snookr-ui-choice__description">{texts().ui.waitingFor(props.waitingFor)}</div>}
                </SnookrUiBar>
            </dialog>
        );
    },
});
