import { defineComponent, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import type { SnookrChoice } from '../classes/SnookrController';
import { SnookrUiBar } from './SnookrUiBar';

/**
 * Question over the table with one button per answer: a modal <dialog>, the table stays visible through the light
 * backdrop. An answer is required, so Escape does not close it.
 */
export const SnookrUiChoiceDialog = defineComponent({
    name: 'SnookrUiChoiceDialog',
    props: {
        choice: { type: Object as PropType<SnookrChoice>, required: true },
        onSelect: { type: Function as PropType<(index: number) => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);

        onMounted(() => dialog.value?.showModal());

        return () => (
            <dialog ref={dialog} class="snookr-ui-choice" aria-label={props.choice.title} onCancel={(event: Event) => event.preventDefault()}>
                <SnookrUiBar class="snookr-ui-choice__panel">
                    <div class="snookr-ui-choice__title snookr-ui-gold">{props.choice.title}</div>
                    <div class="snookr-ui-choice__options">
                        {props.choice.options.map((option, index) => (
                            <button type="button" class="snookr-ui-choice__option" onClick={() => props.onSelect(index)}>
                                <span class="snookr-ui-choice__number">{index + 1}</span>
                                {option}
                            </button>
                        ))}
                    </div>
                </SnookrUiBar>
            </dialog>
        );
    },
});
