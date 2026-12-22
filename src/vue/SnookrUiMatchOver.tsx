import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiGoldButton } from './SnookrUiGoldButton';

/**
 * Result of the match over the table: the winner and the frames won, with the way back to the menu.
 */
export const SnookrUiMatchOver = defineComponent({
    name: 'SnookrUiMatchOver',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => {
            const { players, winner } = props.gameState;
            const winnerName = winner === null ? '' : players[winner].name;

            return (
                <div class="snookr-ui-match-over">
                    <SnookrUiBar class="snookr-ui-match-over__panel">
                        <div class="snookr-ui-match-over__title snookr-ui-gold">{texts().ui.wins(winnerName)}</div>
                        <div class="snookr-ui-match-over__score">
                            <span class="snookr-ui-match-over__name">{players[0].name}</span>
                            <span class="snookr-ui-match-over__frames">{players[0].framesWon ?? 0}</span>
                            <span class="snookr-ui-match-over__colon">:</span>
                            <span class="snookr-ui-match-over__frames">{players[1].framesWon ?? 0}</span>
                            <span class="snookr-ui-match-over__name snookr-ui-match-over__name--right">{players[1].name}</span>
                        </div>
                        <SnookrUiGoldButton class="snookr-ui-match-over__menu" onClick={() => props.onMenu()}>{texts().ui.menu}</SnookrUiGoldButton>
                    </SnookrUiBar>
                </div>
            );
        };
    },
});
