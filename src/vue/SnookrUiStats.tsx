import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { potSuccess } from '../classes/matchStats';
import type { PlayerStats } from '../classes/matchStats';
import { texts } from '../texts/i18n';

/**
 * The statistics of a frame or of the match side by side (SNKR-91): the label in the middle, each player's value on
 * their side, the better value marked.
 */
export const SnookrUiStats = defineComponent({
    name: 'SnookrUiStats',
    props: {
        stats: { type: Array as unknown as PropType<[PlayerStats, PlayerStats]>, required: true },
        /** The game scores points (snooker, the points games of pool): the points row, the breaks in points */
        byPoints: { type: Boolean, required: true },
        /** How long the frame or the match lasted (ms), null: not shown */
        duration: { type: Number as PropType<number | null>, default: null },
    },
    setup(props) {
        return () => {
            const { stats: labels } = texts().ui;
            const [first, second] = props.stats;
            /** [label, the values, the higher one is better (null: neither)] */
            const rows: [string, [string, string], boolean | null][] = [
                ...(props.byPoints ? [[labels.points, [String(first.points), String(second.points)], true] as [string, [string, string], boolean]] : []),
                props.byPoints
                    ? [labels.highestBreak, [String(first.bestBreak), String(second.bestBreak)], true]
                    : [labels.bestRun, [String(first.bestRun), String(second.bestRun)], true],
                [labels.balls, [String(first.balls), String(second.balls)], true],
                [labels.potSuccess, [first, second].map(each => potSuccess(each) === null ? '–' : `${potSuccess(each)}%`) as [string, string], true],
                [labels.visits, [String(first.visits), String(second.visits)], null],
                [labels.fouls, [String(first.fouls), String(second.fouls)], false],
                [labels.shots, [String(first.shots), String(second.shots)], null],
            ];
            const better = (values: [string, string], higher: boolean | null, side: 0 | 1): boolean => {
                const [a, b] = values.map(value => parseFloat(value));
                if (higher === null || Number.isNaN(a) || Number.isNaN(b) || a === b) {
                    return false;
                }
                return (side === 0 ? a > b : b > a) === higher;
            };

            return (
                <table class="snookr-ui-stats">
                    <tbody>
                        {rows.map(([label, values, higher]) => (
                            <tr>
                                <td class={['snookr-ui-stats__value', better(values, higher, 0) && 'snookr-ui-stats__value--better']}>{values[0]}</td>
                                <th class="snookr-ui-stats__label" scope="row">{label}</th>
                                <td class={['snookr-ui-stats__value', better(values, higher, 1) && 'snookr-ui-stats__value--better']}>{values[1]}</td>
                            </tr>
                        ))}
                        {props.duration !== null && (
                            <tr>
                                <td class="snookr-ui-stats__time" colspan={3}>{labels.duration(formatDuration(props.duration))}</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            );
        };
    },
});

/** 754000 → 12:34 */
export function formatDuration(ms: number): string {
    const seconds = Math.round(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
