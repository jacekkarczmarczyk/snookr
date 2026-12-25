import { defineComponent, onBeforeUnmount, onMounted } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../match/gameState';
import type { Training } from '../match/Training';
import { texts } from '../texts/i18n';
import { BallPicture } from './BallPicture';
import { Bar } from './Bar';
import { FullScreenButton } from './FullScreenButton';
import { RoundButton } from './RoundButton';
import { SettingsMenu } from './SettingsMenu';
import { SoundMenu } from './SoundMenu';
import { SpinnerBall } from './SpinnerBall';

/** The balls beside the table (px) */
const BALL_SIZE = 22;

/**
 * Under the table of a training (SNKR-225), in the place of the score: the mouse plays or arranges the balls (U), the
 * layout comes back (R), the balls beside the table to be put on it.
 */
export const TrainingBoard = defineComponent({
    name: 'TrainingBoard',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        training: { type: Object as PropType<Training>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const arranging = (): boolean => !!props.gameState.training?.arranging;

        const keydown = (event: KeyboardEvent): void => {
            const { ctrlKey, altKey, metaKey, target, code } = event;
            if (ctrlKey || altKey || metaKey || (target as Element | null)?.closest?.('input, select, textarea, dialog')) {
                return;
            }
            if (code === 'KeyU') {
                props.training.arrange(!arranging());
            } else if (code === 'KeyR') {
                props.training.restore();
            }
        };
        onMounted(() => window.addEventListener('keydown', keydown));
        onBeforeUnmount(() => window.removeEventListener('keydown', keydown));

        /** The balls beside the table, the same ones (the reds) as one with their number */
        const off = (): { id: number; look: NonNullable<GameState['training']>['off'][number]['look']; count: number }[] => {
            const groups = new Map<string, { id: number; look: NonNullable<GameState['training']>['off'][number]['look']; count: number }>();
            props.gameState.training?.off.forEach(({ id, look }) => {
                const key = JSON.stringify(look);
                const group = groups.get(key);
                if (group) {
                    group.count++;
                } else {
                    groups.set(key, { id, look, count: 1 });
                }
            });
            return [...groups.values()];
        };

        const mode = (label: string, hint: string, on: boolean) => (
            <button type="button" title={hint} class={{ 'is-active': arranging() === on }} aria-pressed={arranging() === on} onClick={() => props.training.arrange(on)}>{label}</button>
        );

        return () => {
            const { training, menu } = texts().ui;
            const balls = off();
            return (
                <div class="snookr-ui-board">
                    <div class="snookr-ui-board__wrap snookr-ui-training">
                        <Bar class="snookr-ui-training__modes">
                            {mode(training.play, training.playHint, false)}
                            {mode(training.arrange, training.arrangeHint, true)}
                        </Bar>
                        <Bar class="snookr-ui-training__actions">
                            <button type="button" title={training.restoreHint} disabled={!props.gameState.training?.canRestore} onClick={() => props.training.restore()}>{training.restore}</button>
                            <button type="button" title={training.clearHint} onClick={() => props.training.clear()}>{training.clear}</button>
                            <button type="button" title={training.rackHint} onClick={() => props.training.rack()}>{training.rack}</button>
                        </Bar>
                        <div class="snookr-ui-board__tab snookr-ui-training__off">
                            {!arranging() && <span>{training.playing}</span>}
                            {arranging() && !balls.length && <span>{training.noneOff}</span>}
                            {arranging() && balls.length > 0 && <span>{training.off}</span>}
                            {arranging() && balls.map(({ id, look, count }) => (
                                <button
                                    key={id}
                                    type="button"
                                    title={training.offHint}
                                    onMousedown={(event: MouseEvent) => {
                                        event.preventDefault();
                                        props.training.take(id);
                                    }}
                                    onClick={() => props.training.put(id)}
                                >
                                    <BallPicture look={look} size={BALL_SIZE} />
                                    {count > 1 && <b>×{count}</b>}
                                </button>
                            ))}
                        </div>
                    </div>
                    <SpinnerBall spinPower={props.gameState.spinPower} played={props.gameState.currentGameState.playing} />
                    <SoundMenu gameState={props.gameState} />
                    <SettingsMenu />
                    <FullScreenButton />
                    <RoundButton title={menu} onClick={() => props.onMenu()}>
                        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                            <path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" />
                        </svg>
                    </RoundButton>
                </div>
            );
        };
    },
});
