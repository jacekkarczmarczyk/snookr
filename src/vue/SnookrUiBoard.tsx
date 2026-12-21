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
        return () => {
            const { players, currentPlayer, isSnooker, isFreeBall, numberOfFrames, spinPower } = props.gameState;
            const breakValue = players[currentPlayer]?.breakValue ?? 0;
            const showTab = breakValue > 0 || isFreeBall;

            return (
                <div class="snookr-ui-board">
                    <div class="snookr-ui-board__wrap">
                        <div class="snookr-ui-board__bar">
                            <SnookrUiPlayerPanel player={players[0]} current={currentPlayer === 0} isSnooker={isSnooker} />
                            <div class="snookr-ui-board__frames">
                                <span>{players[0].framesWon}</span>
                                <small>({numberOfFrames ?? 7})</small>
                                <span>{players[1].framesWon}</span>
                            </div>
                            <SnookrUiPlayerPanel player={players[1]} current={currentPlayer === 1} isSnooker={isSnooker} right />
                        </div>
                        {showTab && (
                            <div class={['snookr-ui-board__tab', currentPlayer === 1 ? 'snookr-ui-board__tab--right' : 'snookr-ui-board__tab--left']}>
                                {breakValue > 0 && <span>Break <b>{breakValue}</b></span>}
                                {isFreeBall && <span class="snookr-ui-board__free-ball">Free ball</span>}
                            </div>
                        )}
                    </div>
                    <SnookrUiSpinnerBall spinPower={spinPower} />
                </div>
            );
        };
    },
});
