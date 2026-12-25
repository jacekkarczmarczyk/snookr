import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../match/gameState';
import type { Seat } from '../players/seats';
import { texts } from '../texts/i18n';
import { Bar } from './Bar';
import { GoldButton } from './GoldButton';
import { StatsTable } from './StatsTable';
import { claudeLevelName } from './TraitsDialog';

/**
 * The name of a player in the score of the frame or the match, with the level under it: of Claude, or of the hand
 * of a human (SNKR-36), as on the welcome screen.
 */
export const ScoreName = defineComponent({
    name: 'ScoreName',
    props: {
        name: { type: String, required: true },
        seat: { type: Object as PropType<Seat>, required: true },
        right: { type: Boolean, default: false },
    },
    setup(props) {
        return () => {
            const { accuracy } = texts().ui;
            const seat = props.seat;
            const level = seat.kind === 'claude' ? claudeLevelName(seat, 'levelShort') : accuracy.short[seat.accuracy ?? 'exact'];
            return (
                <span class={['snookr-ui-match-over__name', { 'snookr-ui-match-over__name--right': props.right }]}>
                    <span class="snookr-ui-match-over__player">{props.name}</span>
                    <span class="snookr-ui-match-over__level">{level}</span>
                </span>
            );
        };
    },
});

/**
 * Result of the match over the table: the winner, the frames won and the statistics of the match (SNKR-91), with
 * a new match of the same kind and the way back to the menu.
 */
export const MatchOverScreen = defineComponent({
    name: 'MatchOverScreen',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
        /** A new match with the same game, rules, table, frames, clock and players (SNKR-97) */
        onPlayAgain: { type: Function as PropType<() => void>, required: true },
        onReplayShot: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => {
            const { players, winner, matchStats, seats } = props.gameState;
            const winnerName = winner === null ? '' : players[winner].name;

            return (
                <div class="snookr-ui-match-over">
                    <Bar class="snookr-ui-match-over__panel">
                        <div class="snookr-ui-match-over__title snookr-ui-gold">{texts().ui.wins(winnerName)}</div>
                        <div class="snookr-ui-match-over__score">
                            <ScoreName name={players[0].name} seat={seats[0]} />
                            <span class="snookr-ui-match-over__frames">{players[0].framesWon ?? 0}</span>
                            <span class="snookr-ui-match-over__colon">:</span>
                            <span class="snookr-ui-match-over__frames">{players[1].framesWon ?? 0}</span>
                            <ScoreName name={players[1].name} seat={seats[1]} right />
                        </div>
                        {matchStats?.reason && <div class="snookr-ui-frame-over__reason snookr-ui-match-over__reason">{matchStats.reason}</div>}
                        {matchStats && [
                            <div class="snookr-ui-match-over__stats-title">{texts().ui.stats.title}</div>,
                            <StatsTable stats={matchStats.players} byPoints={matchStats.byPoints} duration={matchStats.duration} />,
                        ]}
                        <div class="snookr-ui-match-over__actions">
                            <GoldButton class="snookr-ui-match-over__menu" onClick={() => props.onPlayAgain()}>{texts().ui.playAgain}</GoldButton>
                            {props.gameState.canReplayShot && <GoldButton class="snookr-ui-match-over__menu" onClick={() => props.onReplayShot()}>{texts().ui.shotReplay.last}</GoldButton>}
                            <GoldButton class="snookr-ui-match-over__menu" onClick={() => props.onMenu()}>{texts().ui.menu}</GoldButton>
                        </div>
                    </Bar>
                </div>
            );
        };
    },
});
