import { defineComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import type { PropType } from 'vue';
import type { Seat } from '../classes/seats';
import { SnookrGameConfigResolver } from '../classes/SnookrGameConfigResolver';
import { SnookrGameLoader } from '../classes/SnookrGameLoader';
import { getPoolVariant } from '../classes/snookrPoolGames';
import { CLAUDE_LEVEL_IDS } from '../claude/levels';
import type { ClaudeLevelId } from '../claude/levels';
import { CLAUDE_TRAITS, claudePlayer, headLevel, LEVEL_TRAITS, traitsParam } from '../claude/traits';
import type { ClaudeTraits } from '../claude/traits';
import { TRIAL_NAMES, TraitTrials } from '../claude/traitTrials';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiDialogTitle } from './SnookrUiDialogTitle';
import { SnookrUiTabs } from './SnookrUiTabs';

export type ClaudeSeat = Extract<Seat, { kind: 'claude' }>;

/** The name of what the player of Claude is like: its level, or that it has its own traits */
export function claudeLevelName(seat: ClaudeSeat, names: 'levels' | 'levelShort'): string {
    const { claude } = texts().ui;
    return seat.traits ? claude.traits.own : claude[names][seat.level];
}

/**
 * The traits of a player of Claude one by one (SNKR-142): a level fills all of them, each can be moved then. While a
 * slider is held, a panel under it tells what the trait gives on the table, counted by the physics of the game.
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
        /** The slider held now, and what its trait gives */
        const held = ref<keyof ClaudeTraits | null>(null);
        const meaning = ref<string[]>([]);
        const trials = shallowRef<TraitTrials | null>(null);
        let closed = false;
        let timer = 0;

        /** The shots of the exact hand are found one by one, so that the dialog does not stand still */
        const prepareTrials = async (): Promise<void> => {
            const game = await new SnookrGameLoader(new SnookrGameConfigResolver()).loadPool({ table: '9', variant: getPoolVariant('9ball', '')! });
            const made = new TraitTrials(game);
            for (const name of TRIAL_NAMES) {
                await new Promise(resolve => setTimeout(resolve));
                if (closed) {
                    return;
                }
                made.prepare(name);
            }
            trials.value = made;
        };

        const explain = (): void => {
            timer = 0;
            const trait = held.value;
            const { meanings } = texts().ui.claude.traits;
            const player = claudePlayer(level.value, { ...traits });
            if (trait === 'head') {
                meaning.value = meanings.head(player.planDepth, headLevel(traits.head));
            } else if (trait === 'courage') {
                meaning.value = meanings.courage(traits.courage);
            } else if (trait && trials.value) {
                const potted = (name: 'easy' | 'long' | 'hard' | 'bank'): number => trials.value!.measure(name, player).potted;
                meaning.value = trait === 'accuracy' ? meanings.accuracy(potted('easy'), potted('long'))
                    : trait === 'touch' ? meanings.touch(trials.value.measure('position', player).off, potted('hard'))
                        : meanings.eye(potted('bank'));
            }
        };

        const hold = (trait: keyof ClaudeTraits): void => {
            held.value = trait;
            meaning.value = [];
        };
        const letGo = (): void => {
            held.value = null;
        };
        // not counted at every move of the slider, to keep up with the hand
        watch([held, trials, () => traitsParam(traits)], () => {
            timer ||= window.setTimeout(explain, 30);
        });

        onMounted(() => {
            dialog.value?.showModal();
            // released anywhere on the screen
            window.addEventListener('pointerup', letGo);
            window.addEventListener('pointercancel', letGo);
            // without the table the sliders work, only accuracy, touch and eye are not explained
            prepareTrials().catch(error => console.warn('The trials of the traits', error));
        });
        onBeforeUnmount(() => {
            closed = true;
            clearTimeout(timer);
            window.removeEventListener('pointerup', letGo);
            window.removeEventListener('pointercancel', letGo);
        });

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
                        <SnookrUiDialogTitle title={claude.traits.title} onClose={props.onCancel} />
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
                                        onPointerdown={() => hold(trait)}
                                        onInput={(event: Event) => traits[trait] = Number((event.target as HTMLInputElement).value)}
                                    />
                                    <small class="snookr-ui-traits__hint">{claude.traits.hints[trait]}</small>
                                    {held.value === trait && meaning.value.length > 0 && (
                                        <div class="snookr-ui-traits__meaning">
                                            {/* the numbers in gold, not the 100 at the end */}
                                            {meaning.value.map(line => <div>{line.split(/(\d+(?: cm)?)(?!\d|$)/).map((part, index) => index % 2 ? <b>{part}</b> : part)}</div>)}
                                        </div>
                                    )}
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
