import { computed, defineComponent, ref, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { claudeAway, isClaudeSeat } from '../classes/seats';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';

/** The last choice of the commentary for Claude, in localStorage */
const COMMENTARY_KEY = 'snookr.claudeCommentary';

/**
 * Claude plays through a session of Claude Code, not by itself (SNKR-102): while no session waits for the events of a
 * player of Claude, the card over the table says so and gives the words to paste into the session, with the
 * commentary or without. The clocks wait for Claude meanwhile (SnookrController.tickClocks).
 */
export const SnookrUiClaudeConnect = defineComponent({
    name: 'SnookrUiClaudeConnect',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const commentary = ref(localStorage.getItem(COMMENTARY_KEY) === '1');
        const copied = ref(false);
        const hidden = ref(false);

        /** The players of Claude no session plays for yet */
        const away = computed(() => [0, 1].filter(player => claudeAway(props.gameState, player)));
        // a change of who is connected shows the card again
        watch(() => away.value.join(), () => {
            hidden.value = false;
            copied.value = false;
        });

        const prompt = computed(() => {
            const { claude } = texts().ui;
            const port = Number(location.port) || (location.protocol === 'https:' ? 443 : 80);
            const players = away.value.map(player => {
                const seat = props.gameState.seats[player];
                return {
                    number: player + 1,
                    name: props.gameState.players[player].name,
                    level: isClaudeSeat(seat) ? claude.levels[seat.level] : '',
                };
            });
            return claude.connectPrompt(port, players, commentary.value);
        });

        const setCommentary = (value: boolean): void => {
            commentary.value = value;
            copied.value = false;
            localStorage.setItem(COMMENTARY_KEY, value ? '1' : '0');
        };

        const copy = (): void => {
            void navigator.clipboard.writeText(prompt.value).then(() => copied.value = true);
        };

        return () => {
            if (!away.value.length || hidden.value || props.gameState.winner !== null) {
                return null;
            }
            const { claude } = texts().ui;
            return (
                <aside class="snookr-ui-claude-connect" aria-live="polite">
                    <SnookrUiBar class="snookr-ui-claude-connect__panel">
                        <div class="snookr-ui-claude-connect__head">
                            <span class="snookr-ui-claude-connect__dot" aria-hidden="true" />
                            <span class="snookr-ui-gold">{claude.notConnected(away.value.map(player => props.gameState.players[player].name))}</span>
                            <button type="button" class="snookr-ui-claude-connect__close" title={claude.hide} aria-label={claude.hide} onClick={() => hidden.value = true}>×</button>
                        </div>
                        <p class="snookr-ui-claude-connect__text">{claude.connectHint}</p>
                        <div class="snookr-ui-claude-connect__switch" role="radiogroup" aria-label={claude.commentator}>
                            {[false, true].map(value => (
                                <button
                                    type="button"
                                    role="radio"
                                    aria-checked={commentary.value === value}
                                    class={['snookr-ui-claude-connect__option', { 'is-active': commentary.value === value }]}
                                    onClick={() => setCommentary(value)}
                                >
                                    {value ? claude.withCommentary : claude.withoutCommentary}
                                </button>
                            ))}
                        </div>
                        <div class="snookr-ui-claude-connect__prompt">
                            <code>{prompt.value}</code>
                            <button type="button" class="snookr-ui-claude-connect__copy" onClick={copy}>
                                {copied.value ? claude.copied : claude.copy}
                            </button>
                        </div>
                        <p class="snookr-ui-claude-connect__note">{claude.clocksWait}</p>
                    </SnookrUiBar>
                </aside>
            );
        };
    },
});
