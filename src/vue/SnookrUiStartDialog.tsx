import { defineComponent, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiClaudePrompt } from './SnookrUiClaudeConnect';
import type { AwayClaude } from './SnookrUiClaudeConnect';
import { SnookrUiTabs } from './SnookrUiTabs';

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
 * After Play (SNKR-75): the options of the game as last played (the rules, the clock, the table, the reds, who
 * breaks the next frame) and, when Claude plays and no session of Claude Code plays for it yet (SNKR-102), the
 * words to paste; the match starts by itself once Claude is connected (see SnookrUiWelcome), or with Play.
 */
export const SnookrUiStartDialog = defineComponent({
    name: 'SnookrUiStartDialog',
    props: {
        title: { type: String, required: true },
        choices: { type: Array as PropType<StartChoice[]>, required: true },
        /** The players of Claude no session plays for yet */
        away: { type: Array as PropType<AwayClaude[]>, required: true },
        onCancel: { type: Function as PropType<() => void>, required: true },
        onPlay: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);
        onMounted(() => dialog.value?.showModal());

        return () => {
            const { ui } = texts();
            const { claude, start } = ui;
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice snookr-ui-start-dialog"
                    aria-label={props.title}
                    onCancel={(event: Event) => {
                        event.preventDefault();
                        props.onCancel();
                    }}
                >
                    <SnookrUiBar class="snookr-ui-choice__panel snookr-ui-start-dialog__panel">
                        <div class="snookr-ui-choice__title snookr-ui-gold">{props.title}</div>
                        <div class="snookr-ui-start-dialog__body">
                            {START_GROUPS.map((group) => {
                                const choices = props.choices.filter(choice => choice.group === group);
                                return choices.length > 0 && (
                                    <section class="snookr-ui-start-dialog__group" key={group}>
                                        <h3 class="snookr-ui-start-dialog__group-title">{start.groups[group]}</h3>
                                        {choices.map(choice => (
                                            <div class="snookr-ui-start-dialog__choice" key={choice.key}>
                                                <span class="snookr-ui-start-dialog__label">{choice.label}</span>
                                                <SnookrUiTabs class="snookr-ui-start-dialog__tabs" tabs={choice.tabs} value={choice.value} onSelect={choice.onSelect} />
                                            </div>
                                        ))}
                                    </section>
                                );
                            })}
                            {props.away.length > 0 && (
                                <div class="snookr-ui-start-dialog__claude">
                                    <div class="snookr-ui-start-dialog__label">{claude.connectTitle}</div>
                                    <SnookrUiClaudePrompt players={props.away} />
                                    <p class="snookr-ui-claude-connect-dialog__waiting">
                                        <span class="snookr-ui-claude-connect__dot snookr-ui-claude-connect__dot--waiting" aria-hidden="true" />
                                        {claude.waitingForClaude(props.away.map(each => each.name))}
                                    </p>
                                </div>
                            )}
                            <div class="snookr-ui-claude-connect-dialog__buttons">
                                <button type="button" class="snookr-ui-choice__option" onClick={() => props.onCancel()}>{claude.cancel}</button>
                                <button type="button" class="snookr-ui-choice__option snookr-ui-start-dialog__play" onClick={() => props.onPlay()}>
                                    {props.away.length ? claude.playNow : start.play}
                                </button>
                            </div>
                        </div>
                    </SnookrUiBar>
                </dialog>
            );
        };
    },
});
