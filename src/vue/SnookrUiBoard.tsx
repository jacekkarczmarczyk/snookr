import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { SnookrUiPlayerPanel } from './SnookrUiPlayerPanel';
import { SnookrUiSpinnerBall } from './SnookrUiSpinnerBall';

export const SnookrUiBoard = defineComponent({
    name: 'SnookrUiBoard',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => {
            const { players, currentPlayer, isSnooker, isFreeBall, raceTo, spinPower, muted } = props.gameState;
            const breakValue = players[currentPlayer]?.breakValue ?? 0;
            const showTab = breakValue > 0 || isFreeBall;

            return (
                <div class="snookr-ui-board">
                    <div class="snookr-ui-board__wrap">
                        <div class="snookr-ui-board__bar">
                            <SnookrUiPlayerPanel player={players[0]} current={currentPlayer === 0} isSnooker={isSnooker} />
                            <div class="snookr-ui-board__frames">
                                <span>{players[0].framesWon}</span>
                                {/* best of: the number of frames that decides the match */}
                                <small>({2 * raceTo - 1})</small>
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
                    <button
                        type="button"
                        class={['snookr-ui-board__mute', { 'snookr-ui-board__mute--muted': muted }]}
                        title={muted ? 'Włącz dźwięk' : 'Wycisz'}
                        onClick={() => props.gameState.muted = !muted}
                    >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                            <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
                            {muted
                                ? <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
                                : <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />}
                        </svg>
                    </button>
                    <button
                        type="button"
                        class="snookr-ui-board__menu"
                        title="Menu"
                        onClick={() => {
                            if (props.gameState.winner !== null || confirm('Przerwać mecz i wrócić do menu?')) {
                                props.onMenu();
                            }
                        }}
                    >
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                            <path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
                        </svg>
                    </button>
                </div>
            );
        };
    },
});
