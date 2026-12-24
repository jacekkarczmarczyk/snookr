import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { claudeAway, claudeWaits, isClaudeSeat } from '../classes/seats';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';

/**
 * Claude is held back (SNKR-153): a card over the top of the table, at once when it is held in its own turn, also while
 * its last shot still rolls. Not in the turn of a human, who plays as always (the button on the board tells it).
 */
export const SnookrUiClaudeHeld = defineComponent({
    name: 'SnookrUiClaudeHeld',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onRelease: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => {
            const { claudeHeld, winner, seats, currentPlayer } = props.gameState;
            const shown = claudeHeld && winner === null && (isClaudeSeat(seats[currentPlayer]) || claudeWaits(props.gameState))
                // not over the card that asks to connect it
                && !claudeAway(props.gameState, currentPlayer);
            if (!shown) {
                return null;
            }
            const { holdClaude } = texts().ui;
            return (
                <aside class="snookr-ui-replay" role="status">
                    <SnookrUiBar class="snookr-ui-replay__panel">
                        <div class="snookr-ui-replay__row">
                            <span class="snookr-ui-replay__title snookr-ui-gold">❚❚ {holdClaude.title}</span>
                            <span class="snookr-ui-replay__note">{holdClaude.note}</span>
                            <button type="button" class="snookr-ui-gold-button snookr-ui-replay__button" onClick={() => props.onRelease()}>▶ {holdClaude.release}</button>
                        </div>
                    </SnookrUiBar>
                </aside>
            );
        };
    },
});
