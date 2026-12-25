import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { texts } from '../texts/i18n';

/** The × in the gold title of a dialog, a panel or a card */
export const SnookrUiCloseButton = defineComponent({
    name: 'SnookrUiCloseButton',
    props: {
        onClose: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => {
            const { close } = texts().ui;
            return (
                <button type="button" class="snookr-ui-close" title={close} aria-label={close} onClick={() => props.onClose()}>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19" /></svg>
                </button>
            );
        };
    },
});

/** The title of a dialog that can be closed without an answer */
export const SnookrUiDialogTitle = defineComponent({
    name: 'SnookrUiDialogTitle',
    props: {
        title: { type: String, required: true },
        onClose: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => (
            <div class="snookr-ui-choice__title snookr-ui-choice__title--closed snookr-ui-gold">
                {props.title}
                <SnookrUiCloseButton onClose={props.onClose} />
            </div>
        );
    },
});
