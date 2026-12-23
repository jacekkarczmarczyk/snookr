import { defineComponent, onMounted, reactive, ref } from 'vue';
import type { PropType } from 'vue';
import type { Seat } from '../classes/seats';
import { CLAUDE_LEVEL_IDS } from '../claude/levels';
import type { ClaudeLevelId } from '../claude/levels';
import { CLAUDE_TRAITS, LEVEL_TRAITS, traitsParam } from '../claude/traits';
import type { ClaudeTraits } from '../claude/traits';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiTabs } from './SnookrUiTabs';

export type ClaudeSeat = Extract<Seat, { kind: 'claude' }>;

/** The name of what the player of Claude is like: its level, or that it has its own traits */
export function claudeLevelName(seat: ClaudeSeat, names: 'levels' | 'levelShort'): string {
    const { claude } = texts().ui;
    return seat.traits ? claude.traits.own : claude[names][seat.level];
}

/**
 * The traits of a player of Claude one by one (SNKR-142): a level fills all of them, each can be moved then.
 */
export const SnookrUiTraitsDialog = defineComponent({
    name: 'SnookrUiTraitsDialog',
    props: {
        seat: { type: Object as PropType<ClaudeSeat>, required: true },
        onCancel: { type: Function as PropType<() => void>, required: true },
        onDone: { type: Function as PropType<(seat: ClaudeSeat) => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);
        const level = ref<ClaudeLevelId>(props.seat.level);
        const traits = reactive<ClaudeTraits>({ ...props.seat.traits ?? LEVEL_TRAITS[props.seat.level] });
        onMounted(() => dialog.value?.showModal());

        /** The level with exactly these traits */
        const preset = (): ClaudeLevelId | undefined => CLAUDE_LEVEL_IDS.find(id => traitsParam(LEVEL_TRAITS[id]) === traitsParam(traits));

        const done = (): void => {
            const same = preset();
            props.onDone(same ? { kind: 'claude', level: same } : { kind: 'claude', level: level.value, traits: { ...traits } });
        };

        return () => {
            const { claude } = texts().ui;
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice snookr-ui-traits"
                    aria-label={claude.traits.title}
                    onCancel={(event: Event) => {
                        event.preventDefault();
                        props.onCancel();
                    }}
                >
                    <SnookrUiBar class="snookr-ui-choice__panel snookr-ui-start-dialog__panel">
                        <div class="snookr-ui-choice__title snookr-ui-gold">{claude.traits.title}</div>
                        <div class="snookr-ui-start-dialog__body">
                            <SnookrUiTabs
                                class="snookr-ui-start-dialog__tabs"
                                tabs={CLAUDE_LEVEL_IDS.map(id => ({ value: id, label: claude.levelShort[id] }))}
                                value={preset() ?? ''}
                                onSelect={id => {
                                    level.value = id as ClaudeLevelId;
                                    Object.assign(traits, LEVEL_TRAITS[level.value]);
                                }}
                            />
                            {CLAUDE_TRAITS.map(trait => (
                                <label class="snookr-ui-traits__trait" key={trait}>
                                    <span class="snookr-ui-traits__name">{claude.traits.names[trait]}</span>
                                    <output class="snookr-ui-traits__value">{traits[trait]}</output>
                                    <input
                                        type="range"
                                        min="0"
                                        max="100"
                                        value={traits[trait]}
                                        onInput={(event: Event) => traits[trait] = Number((event.target as HTMLInputElement).value)}
                                    />
                                    <small class="snookr-ui-traits__hint">{claude.traits.hints[trait]}</small>
                                </label>
                            ))}
                            <div class="snookr-ui-claude-connect-dialog__buttons">
                                <button type="button" class="snookr-ui-choice__option" onClick={() => props.onCancel()}>{claude.cancel}</button>
                                <button type="button" class="snookr-ui-choice__option snookr-ui-start-dialog__play" onClick={done}>{claude.traits.done}</button>
                            </div>
                        </div>
                    </SnookrUiBar>
                </dialog>
            );
        };
    },
});
