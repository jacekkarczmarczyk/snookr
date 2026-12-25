import { computed, defineComponent, ref, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { claudeAway, isClaudeSeat } from '../classes/seats';
import { texts } from '../texts/i18n';
import { appSettingsDialog } from './SnookrUiAppSettings';
import { SnookrUiBar } from './SnookrUiBar';
import { claudeLevelName } from './SnookrUiTraitsDialog';
import type { ClaudeSeat } from './SnookrUiTraitsDialog';

/** The last choice of the commentary for Claude, in localStorage */
const COMMENTARY_KEY = 'snookr.claudeCommentary';

/** A player of Claude no session plays for yet */
export interface AwayClaude {
    /** 0 or 1 */
    player: number;
    name: string;
    seat: ClaudeSeat;
}

/** The players of Claude in the seats no session plays for yet (SNKR-102) */
export function awayClaudes(state: Pick<GameState, 'seats' | 'claudeConnection'>, names: readonly string[]): AwayClaude[] {
    return [0, 1].flatMap(player => {
        const seat = state.seats[player];
        return claudeAway(state, player) && isClaudeSeat(seat) ? [{ player, name: names[player], seat }] : [];
    });
}

/** Words to paste with the button that copies them */
const SnookrUiClaudeWords = defineComponent({
    name: 'SnookrUiClaudeWords',
    props: {
        words: { type: String, required: true },
    },
    setup(props) {
        const copied = ref(false);
        watch(() => props.words, () => copied.value = false);
        const copy = (): void => {
            void navigator.clipboard.writeText(props.words).then(() => copied.value = true);
        };
        return () => {
            const { claude } = texts().ui;
            return (
                <div class="snookr-ui-claude-prompt__words">
                    <code>{props.words}</code>
                    <button type="button" class="snookr-ui-claude-prompt__copy" onClick={copy}>
                        {copied.value ? claude.copied : claude.copy}
                    </button>
                </div>
            );
        };
    },
});

/**
 * What to paste into the session of Claude Code that plays (SNKR-102), and with the commentary chosen into the one that
 * commentates (SNKR-158).
 */
export const SnookrUiClaudePrompt = defineComponent({
    name: 'SnookrUiClaudePrompt',
    props: {
        players: { type: Array as PropType<AwayClaude[]>, required: true },
    },
    setup(props) {
        const commentary = ref(localStorage.getItem(COMMENTARY_KEY) === '1');
        const port = Number(location.port) || (location.protocol === 'https:' ? 443 : 80);

        const prompt = computed(() => {
            const players = props.players.map(each => ({ number: each.player + 1, name: each.name, level: claudeLevelName(each.seat, 'levels') }));
            return texts().ui.claude.connectPrompt(port, players);
        });

        const setCommentary = (value: boolean): void => {
            commentary.value = value;
            localStorage.setItem(COMMENTARY_KEY, value ? '1' : '0');
        };

        return () => {
            const { claude } = texts().ui;
            return (
                <div class="snookr-ui-claude-prompt">
                    <p class="snookr-ui-claude-prompt__text">{claude.connectHint}</p>
                    <SnookrUiClaudeWords words={prompt.value} />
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
                    {commentary.value && (
                        <>
                            <p class="snookr-ui-claude-prompt__text">{claude.commentatorHint}</p>
                            <SnookrUiClaudeWords words={claude.commentatorPrompt(port)} />
                        </>
                    )}
                </div>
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
        /** What is wrong with the Claude the game runs by itself (SNKR-182), each trouble once */
        const troubles = computed(() => {
            const trouble = props.gameState.claudeConnection?.own?.trouble;
            return trouble ? [...new Set([...trouble.players, trouble.commentator].filter(each => each !== null))] : [];
        });
        // a change of who is connected shows the card again
        watch(() => [...away.value.map(each => each.player), ...troubles.value].join(), () => hidden.value = false);

        return () => {
            const { claudeConnection, winner } = props.gameState;
            const own = claudeConnection?.own;
            if (!away.value.length && !troubles.value.length || winner !== null) {
                return null;
            }
            const { claude } = texts().ui;
            const title = claude.notConnected(away.value.length ? away.value.map(each => each.name) : [claude.commentator]);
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
                        {own
                            ? (
                                <div class="snookr-ui-claude-prompt">
                                    {troubles.value.map(trouble => <p class="snookr-ui-claude-prompt__text" key={trouble}>{trouble}</p>)}
                                    <button type="button" class="snookr-ui-choice__option" onClick={own.retry}>{claude.retry}</button>
                                    <button type="button" class="snookr-ui-choice__option" onClick={() => appSettingsDialog.open = true}>{texts().ui.appSettings.title}</button>
                                </div>
                            )
                            : <SnookrUiClaudePrompt players={away.value} />}
                        {away.value.length > 0 && <p class="snookr-ui-claude-connect__note">{claude.clocksWait}</p>}
                    </SnookrUiBar>
                </aside>
            );
        };
    },
});
