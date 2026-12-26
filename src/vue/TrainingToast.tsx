import { defineComponent, watch } from 'vue';
import type { PropType } from 'vue';
import type { TrainingState } from '../match/gameState';
import { CloseButton } from './DialogTitle';
import { robotIcon } from './robotIcon';

/**
 * What was played, or why it was not, over the lower side of the table (SNKR-237): goes with the × or by itself, when the bar
 * under the words has run out (its time and the stop under the mouse are in training.css)
 */
export const TrainingToast = defineComponent({
    name: 'TrainingToast',
    props: {
        said: { type: Object as PropType<TrainingState['said']>, default: null },
        onGone: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        // the same words said again: a new bar
        let told = 0;
        watch(() => props.said, () => told++);

        return () => (
            <div class="snookr-ui-training-toast" role="status">
                {props.said && (
                    <div key={told} class={['snookr-ui-training-toast__card', { 'is-refused': props.said.refused }]}>
                        {robotIcon(24)}
                        <p>{props.said.text}</p>
                        <CloseButton onClose={props.onGone} />
                        <i class="snookr-ui-training-toast__time" onAnimationend={() => props.onGone()} />
                    </div>
                )}
            </div>
        );
    },
});
