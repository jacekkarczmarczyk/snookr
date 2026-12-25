import { defineComponent, onMounted, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';
import { DialogTitle } from './DialogTitle';
import { ClaudePrompt } from './ClaudeConnect';
import type { AwayClaude } from './ClaudeConnect';
import { Tabs } from './Tabs';

/** The groups of the choices, in this order: of the rules, of the table */
export const START_GROUPS = ['rules', 'table'] as const;
export type StartGroup = typeof START_GROUPS[number];

/** One choice of the dialog: its group, its name and the options */
export interface StartChoice {
    key: string;
    group: StartGroup;
    label: string;
    tabs: { value: string; label: string }[];
    value: string;
    onSelect: (value: string) => void;
}

/**
 * After Play (SNKR-75): the options of the game as last played, the rules (the variant, the clock, the reds, who breaks
 * the next frame) beside the table. When Claude plays and no session of Claude Code plays for it yet (SNKR-102), Play
 * leads to the second step (SNKR-133): the words to paste; the match starts by itself once Claude is connected, or
 * without waiting.
 */
export const StartDialog = defineComponent({
    name: 'StartDialog',
    props: {
        title: { type: String, required: true },
        choices: { type: Array as PropType<StartChoice[]>, required: true },
        /** The players of Claude no session plays for yet */
        away: { type: Array as PropType<AwayClaude[]>, required: true },
        onCancel: { type: Function as PropType<() => void>, required: true },
        onPlay: { type: Function as PropType<() => void>, required: true },
        /** The same table for a training, without a match (SNKR-225) */
        onTrain: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);
        /** The second step: the options are chosen, waiting for Claude */
        const connecting = ref(false);
        onMounted(() => dialog.value?.showModal());

        watch(() => props.away.length, (away) => {
            if (connecting.value && away === 0) {
                props.onPlay();
            }
        });

        const play = (): void => {
            if (props.away.length) {
                connecting.value = true;
            } else {
                props.onPlay();
            }
        };

        const back = (): void => {
            if (connecting.value) {
                connecting.value = false;
            } else {
                props.onCancel();
            }
        };

        const renderChoices = () => (
            <div class="snookr-ui-start-dialog__groups">
                {START_GROUPS.map((group) => {
                    const choices = props.choices.filter(choice => choice.group === group);
                    return choices.length > 0 && (
                        <section class="snookr-ui-start-dialog__group" key={group}>
                            <h3 class="snookr-ui-start-dialog__group-title">{texts().ui.start.groups[group]}</h3>
                            {choices.map(choice => (
                                <div class="snookr-ui-start-dialog__choice" key={choice.key}>
                                    <span class="snookr-ui-start-dialog__label">{choice.label}</span>
                                    <Tabs class="snookr-ui-start-dialog__tabs" tabs={choice.tabs} value={choice.value} onSelect={choice.onSelect} />
                                </div>
                            ))}
                        </section>
                    );
                })}
            </div>
        );

        const renderConnect = () => {
            const { claude } = texts().ui;
            return (
                <div class="snookr-ui-start-dialog__claude">
                    <ClaudePrompt players={props.away} />
                    <p class="snookr-ui-claude-connect-dialog__waiting">
                        <span class="snookr-ui-claude-connect__dot snookr-ui-claude-connect__dot--waiting" aria-hidden="true" />
                        {claude.waitingForClaude(props.away.map(each => each.name))}
                    </p>
                </div>
            );
        };

        return () => {
            const { claude, start, training } = texts().ui;
            const title = connecting.value ? claude.connectTitle : props.title;
            const grouped = !connecting.value && START_GROUPS.every(group => props.choices.some(choice => choice.group === group));
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice snookr-ui-start-dialog"
                    aria-label={title}
                    onCancel={(event: Event) => {
                        event.preventDefault();
                        back();
                    }}
                >
                    <Bar class={['snookr-ui-choice__panel snookr-ui-start-dialog__panel', { 'snookr-ui-start-dialog__panel--wide': grouped }]}>
                        <DialogTitle title={title} onClose={props.onCancel} />
                        <div class="snookr-ui-start-dialog__body">
                            {connecting.value ? renderConnect() : renderChoices()}
                            <div class="snookr-ui-claude-connect-dialog__buttons">
                                <button type="button" class="snookr-ui-choice__option" onClick={back}>{connecting.value ? start.back : claude.cancel}</button>
                                {!connecting.value && <button type="button" class="snookr-ui-choice__option snookr-ui-start-dialog__train" onClick={props.onTrain}>{training.title}</button>}
                                <button type="button" class="snookr-ui-choice__option snookr-ui-start-dialog__play" onClick={connecting.value ? () => props.onPlay() : play}>
                                    {connecting.value ? claude.playNow : start.play}
                                </button>
                            </div>
                        </div>
                    </Bar>
                </dialog>
            );
        };
    },
});
