import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { PlayerState } from '../classes/SnookrController';
import { isClaudeSeat } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { texts } from '../texts/i18n';
import { claudeLevelName } from './SnookrUiTraitsDialog';

export const SnookrUiPlayerPanel = defineComponent({
    name: 'SnookrUiPlayerPanel',
    props: {
        player: { type: Object as PropType<PlayerState>, required: true },
        /** Who plays: next to the name the level of Claude, or of the hand of the human (SNKR-121) */
        seat: { type: Object as PropType<Seat>, default: undefined },
        /** No session of Claude plays for the player yet (SNKR-102) */
        away: Boolean,
        current: Boolean,
        right: Boolean,
    },
    setup(props) {
        return () => {
            const { claude, accuracy } = texts().ui;
            const { seat } = props;
            const level = isClaudeSeat(seat) ? (
                <span
                    class={['snookr-ui-player-panel__level', { 'snookr-ui-player-panel__level--away': props.away }]}
                    title={`Claude · ${claudeLevelName(seat, 'levels')}${props.away ? ` · ${claude.away}` : ''}`}
                >
                    {claudeLevelName(seat, 'levelShort')}
                </span>
            ) : seat && (
                <span class="snookr-ui-player-panel__level" title={`${accuracy.levels[seat.accuracy ?? 'exact']}: ${accuracy.hints[seat.accuracy ?? 'exact']}`}>
                    {accuracy.short[seat.accuracy ?? 'exact']}
                </span>
            );
            const arrow = <span class="snookr-ui-player-panel__arrow">{props.right ? '◀' : '▶'}</span>;
            const name = (
                <span class="snookr-ui-player-panel__name">
                    {props.right && level}
                    {props.player.name}
                    {!props.right && level}
                </span>
            );
            const score = <span class="snookr-ui-player-panel__score">{props.player.score}</span>;

            return (
                <div class={['snookr-ui-player-panel', { current: props.current, right: props.right }]}>
                    {props.right ? [score, name, arrow] : [arrow, name, score]}
                </div>
            );
        };
    },
});
