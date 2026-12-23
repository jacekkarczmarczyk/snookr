import { defineComponent, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import type { FrameOver, GameState } from '../classes/SnookrController';
import { texts } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { SnookrUiGoldButton } from './SnookrUiGoldButton';
import { SnookrUiScoreName } from './SnookrUiMatchOver';
import { SnookrUiStats } from './SnookrUiStats';

/**
 * The end of a frame that is not the end of the match (SNKR-90): who won it and why, the frames, the statistics of
 * the frame (SNKR-91), who breaks the next one, and the button to go on. A modal <dialog>: Escape goes on as well.
 */
export const SnookrUiFrameOver = defineComponent({
    name: 'SnookrUiFrameOver',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        frameOver: { type: Object as PropType<FrameOver>, required: true },
        onContinue: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const dialog = ref<HTMLDialogElement | null>(null);

        onMounted(() => dialog.value?.showModal());

        return () => {
            const { ui } = texts();
            const { players, seats } = props.gameState;
            const { stats, reason, nextBreaker, byPoints } = props.frameOver;

            return (
                <dialog
                    ref={dialog}
                    class="snookr-ui-frame-over"
                    aria-label={ui.frameWon(players[stats.winner].name, stats.frame)}
                    onCancel={(event: Event) => {
                        event.preventDefault();
                        props.onContinue();
                    }}
                >
                    <SnookrUiBar class="snookr-ui-frame-over__panel">
                        <div class="snookr-ui-frame-over__title snookr-ui-gold">{ui.frameWon(players[stats.winner].name, stats.frame)}</div>
                        {reason && <div class="snookr-ui-frame-over__reason">{reason}</div>}
                        <div class="snookr-ui-match-over__score">
                            <SnookrUiScoreName name={players[0].name} seat={seats[0]} />
                            <span class="snookr-ui-match-over__frames">{players[0].framesWon ?? 0}</span>
                            <span class="snookr-ui-match-over__colon">:</span>
                            <span class="snookr-ui-match-over__frames">{players[1].framesWon ?? 0}</span>
                            <SnookrUiScoreName name={players[1].name} seat={seats[1]} right />
                        </div>
                        <SnookrUiStats stats={stats.players} byPoints={byPoints} duration={stats.duration} />
                        <div class="snookr-ui-frame-over__next">{ui.breaksNext(players[nextBreaker].name)}</div>
                        <SnookrUiGoldButton class="snookr-ui-match-over__menu" onClick={() => props.onContinue()}>{ui.continue}</SnookrUiGoldButton>
                    </SnookrUiBar>
                </dialog>
            );
        };
    },
});
