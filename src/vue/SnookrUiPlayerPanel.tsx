import { defineComponent, vShow, withDirectives } from 'vue';
import type { PropType } from 'vue';
import type { PlayerState } from '../classes/SnookrController';

export const SnookrUiPlayerPanel = defineComponent({
    name: 'SnookrUiPlayerPanel',
    props: {
        player: { type: Object as PropType<PlayerState>, required: true },
        current: Boolean,
        isSnooker: Boolean,
        rule: { type: String, default: '' },
    },
    setup(props) {
        return () => (
            <div class="snookr-ui-player-panel">
                <div class={{ current: props.current, snookered: props.isSnooker }}>
                    <div class="score-container">
                        <div class="player-name">{props.player.name}</div>
                        <div class="score">{props.player.score}</div>
                        <div class="frames-won">{props.player.framesWon}</div>
                    </div>
                    {withDirectives(<div class="break">Break: {props.player.breakValue}</div>, [[vShow, props.current]])}
                    {withDirectives(<div class="next-rule">{props.rule}</div>, [[vShow, props.current]])}
                </div>
            </div>
        );
    },
});
