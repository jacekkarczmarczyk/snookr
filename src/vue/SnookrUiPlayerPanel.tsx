import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { PlayerState } from '../classes/SnookrController';

export const SnookrUiPlayerPanel = defineComponent({
    name: 'SnookrUiPlayerPanel',
    props: {
        player: { type: Object as PropType<PlayerState>, required: true },
        current: Boolean,
        isSnooker: Boolean,
        right: Boolean,
    },
    setup(props) {
        return () => {
            const arrow = <span class="snookr-ui-player-panel__arrow">{props.right ? '◀' : '▶'}</span>;
            const name = <span class="snookr-ui-player-panel__name">{props.player.name}</span>;
            const score = <span class="snookr-ui-player-panel__score">{props.player.score}</span>;

            return (
                <div class={['snookr-ui-player-panel', { current: props.current, snookered: props.isSnooker, right: props.right }]}>
                    {props.right ? [score, name, arrow] : [arrow, name, score]}
                </div>
            );
        };
    },
});
