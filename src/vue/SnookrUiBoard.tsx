import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { SnookrUiPlayerPanel } from './SnookrUiPlayerPanel';
import { SnookrUiSpinnerBall } from './SnookrUiSpinnerBall';

export const SnookrUiBoard = defineComponent({
    name: 'SnookrUiBoard',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        return () => (
            <div class="snookr-ui-board">
                <SnookrUiPlayerPanel player={props.gameState.players[0]} current={props.gameState.currentPlayer === 0} rule={props.gameState.currentRule} isSnooker={props.gameState.isSnooker} />
                <div class="snookr-ui-board__frame-count-panel">(7)</div>
                <SnookrUiPlayerPanel player={props.gameState.players[1]} current={props.gameState.currentPlayer === 1} rule={props.gameState.currentRule} isSnooker={props.gameState.isSnooker} />
                <SnookrUiSpinnerBall spinPower={props.gameState.spinPower} />
            </div>
        );
    },
});
