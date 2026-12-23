import { computed, defineComponent, onMounted, ref, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { claudeAway, isClaudeSeat } from '../classes/seats';
import type { ClaudeLevelId } from '../claude/levels';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';

/** The last choice of the commentary for Claude, in localStorage */
const COMMENTARY_KEY = 'snookr.claudeCommentary';

/** A player of Claude no session plays for yet */
export interface AwayClaude {
    /** 0 or 1 */
    player: number;
    name: string;
    level: ClaudeLevelId;
}

/** The players of Claude in the seats no session plays for yet (SNKR-102) */
export function awayClaudes(state: Pick<GameState, 'seats' | 'claudeConnection'>, names: readonly string[]): AwayClaude[] {
    return [0, 1].flatMap(player => {
        const seat = state.seats[player];
        return claudeAway(state, player) && isClaudeSeat(seat) ? [{ player, name: names[player], level: seat.level }] : [];
    });
}

/**
 * What to paste into the session of Claude Code (SNKR-102): the choice of the commentary, the words, the copy button.
 */
export const SnookrUiClaudePrompt = defineComponent({
    name: 'SnookrUiClaudePrompt',
    props: {
        players: { type: Array as PropType<AwayClaude[]>, required: true },
    },
    setup(props) {
        const commentary = ref(localStorage.getItem(COMMENTARY_KEY) === '1');
        const copied = ref(false);

        const prompt = computed(() => {
            const { claude } = texts().ui;
            const port = Number(location.port) || (location.protocol === 'https:' ? 443 : 80);
            const players = props.players.map(each => ({ number: each.player + 1, name: each.name, level: claude.levels[each.level] }));
            return claude.connectPrompt(port, players, commentary.value);
        });
        watch(prompt, () => copied.value = false);

        const setCommentary = (value: boolean): void => {
            commentary.value = value;
            localStorage.setItem(COMMENTARY_KEY, value ? '1' : '0');
        };

        const copy = (): void => {
            void navigator.clipboard.writeText(prompt.value).then(() => copied.value = true);
        };

        return () => {
            const { claude } = texts().ui;
            return (
                <div class="snookr-ui-claude-prompt">
                    <p class="snookr-ui-claude-prompt__text">{claude.connectHint}</p>
                    <div class="snookr-ui-claude-prompt__switch" role="radiogroup" aria-label={claude.commentator}>
                        {[false, true].map(value => (
                            <button
                                type="button"
                                role="radio"
                                aria-checked={commentary.value === value}
                                class={['snookr-ui-claude-prompt__option', { 'is-active': commentary.value === value }]}
                                onClick={() => setCommentary(value)}
                            >
                                {value ? claude.withCommentary : claude.withoutCommentary}
                            </button>
                        ))}
                    </div>
                    <div class="snookr-ui-claude-prompt__words">
                        <code>{prompt.value}</code>
                        <button type="button" class="snookr-ui-claude-prompt__copy" onClick={copy}>
                            {copied.value ? claude.copied : claude.copy}
                        </button>
                    </div>
                </div>
            );
        };
    },
});

/**
 * Before the match (SNKR-102): Claude plays through a session of Claude Code, so the match waits until a session
 * plays for every player of Claude; it starts by itself then. Or the players start it without waiting.
 */
export const SnookrUiClaudeConnectDialog = defineComponent({
    name: 'SnookrUiClaudeConnectDialog',
    props: {
        players: { type: Array as PropType<AwayClaude[]>, required: true },
        onCancel: { type: Function as PropType<() => void>, required: true },
        onPlayNow: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);
        onMounted(() => dialog.value?.showModal());

        return () => {
            const { claude } = texts().ui;
            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-choice snookr-ui-claude-connect-dialog"
                    aria-label={claude.connectTitle}
                    onCancel={(event: Event) => {
                        event.preventDefault();
                        props.onCancel();
                    }}
                >
                    <SnookrUiBar class="snookr-ui-choice__panel snookr-ui-claude-connect-dialog__panel">
                        <div class="snookr-ui-choice__title snookr-ui-gold">{claude.connectTitle}</div>
                        <div class="snookr-ui-claude-connect-dialog__body">
                            <SnookrUiClaudePrompt players={props.players} />
                            <p class="snookr-ui-claude-connect-dialog__waiting">
                                <span class="snookr-ui-claude-connect__dot snookr-ui-claude-connect__dot--waiting" aria-hidden="true" />
                                {claude.waitingForClaude(props.players.map(each => each.name))}
                            </p>
                            <div class="snookr-ui-claude-connect-dialog__buttons">
                                <button type="button" class="snookr-ui-choice__option" onClick={() => props.onCancel()}>{claude.cancel}</button>
                                <button type="button" class="snookr-ui-choice__option" onClick={() => props.onPlayNow()}>{claude.playNow}</button>
                            </div>
                        </div>
                    </SnookrUiBar>
                </dialog>
            );
        };
    },
});

/**
 * In the match (SNKR-102): while no session plays for a player of Claude (e.g. it went away), the card over the table
 * says so with the words to paste; hidden, it stays as a small button. The clocks wait for Claude meanwhile
 * (SnookrController.tickClocks).
 */
export const SnookrUiClaudeConnect = defineComponent({
    name: 'SnookrUiClaudeConnect',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const hidden = ref(false);
        const away = computed(() => awayClaudes(props.gameState, props.gameState.players.map(player => player.name)));
        // a change of who is connected shows the card again
        watch(() => away.value.map(each => each.player).join(), () => hidden.value = false);

        return () => {
            if (!away.value.length || props.gameState.winner !== null) {
                return null;
            }
            const { claude } = texts().ui;
            const title = claude.notConnected(away.value.map(each => each.name));
            if (hidden.value) {
                return (
                    <button type="button" class="snookr-ui-claude-connect snookr-ui-claude-connect--pill" onClick={() => hidden.value = false}>
                        <span class="snookr-ui-claude-connect__dot" aria-hidden="true" />
                        {title}
                    </button>
                );
            }
            return (
                <aside class="snookr-ui-claude-connect" aria-live="polite">
                    <SnookrUiBar class="snookr-ui-claude-connect__panel">
                        <div class="snookr-ui-claude-connect__head">
                            <span class="snookr-ui-claude-connect__dot" aria-hidden="true" />
                            <span class="snookr-ui-gold">{title}</span>
                            <button type="button" class="snookr-ui-claude-connect__close" title={claude.hide} aria-label={claude.hide} onClick={() => hidden.value = true}>×</button>
                        </div>
                        <SnookrUiClaudePrompt players={away.value} />
                        <p class="snookr-ui-claude-connect__note">{claude.clocksWait}</p>
                    </SnookrUiBar>
                </aside>
            );
        };
    },
});
