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
import { replayIcon } from './ShotReplayBar';
import { soundIcon } from './SoundMenu';
import { SpinnerBall } from './SpinnerBall';

/** The balls beside the table (px) */
const BALL_SIZE = 22;

/**
 * Under the table of a training (SNKR-225), in the place of the score: the shots and the moves of the balls are taken back
 * (Ctrl+Z) or done again (Ctrl+Y), the layout comes back (R), the balls beside the table to be put on it.
 */
export const TrainingBoard = defineComponent({
    name: 'TrainingBoard',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        training: { type: Object as PropType<Training>, required: true },
        onReplay: { type: Function as PropType<() => void>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        /** The shots are played again: the table is only watched */
        const isWatched = (): boolean => !!props.gameState.training?.replay;

        const keydown = (event: KeyboardEvent): void => {
            const { ctrlKey, shiftKey, altKey, metaKey, target, code, key } = event;
            if (isWatched() || altKey || metaKey || (target as Element | null)?.closest?.('input, select, textarea, dialog')) {
                return;
            }
            if (ctrlKey) {
                const letter = key.toLowerCase();
                if (letter === 'y' || (letter === 'z' && shiftKey)) {
                    event.preventDefault();
                    props.training.redo();
                } else if (letter === 'z') {
                    event.preventDefault();
                    props.training.undo();
                }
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

        return () => {
            const { training, menu } = texts().ui;
            const { muted, currentGameState } = props.gameState;
            const balls = off();
            const watched = isWatched();
            const canReplay = !watched && !currentGameState.playing && !!props.gameState.training?.canReplay;
            return (
                <div class="snookr-ui-board">
                    <div class="snookr-ui-board__wrap snookr-ui-training">
                        <Bar class="snookr-ui-training__actions">
                            <button type="button" title={training.undoHint} disabled={watched || !props.gameState.training?.canUndo} onClick={() => props.training.undo()}>{training.undo}</button>
                            <button type="button" title={training.redoHint} disabled={watched || !props.gameState.training?.canRedo} onClick={() => props.training.redo()}>{training.redo}</button>
                            <button type="button" title={training.restoreHint} disabled={watched || !props.gameState.training?.canRestore} onClick={() => props.training.restore()}>{training.restore}</button>
                            <button type="button" title={training.clearHint} disabled={watched} onClick={() => props.training.clear()}>{training.clear}</button>
                            <button type="button" title={training.rackHint} disabled={watched} onClick={() => props.training.rack()}>{training.rack}</button>
                        </Bar>
                        <div class="snookr-ui-board__tab snookr-ui-training__off">
                            <span>{balls.length ? training.off : training.noneOff}</span>
                            {balls.map(({ id, look, count }) => (
                                <button
                                    key={id}
                                    type="button"
                                    title={training.offHint}
                                    disabled={watched}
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
                    {/* nothing but the balls is heard here: no crowd, no commentator */}
                    <RoundButton title={muted ? training.soundOn : training.soundOff} dimmed={muted} onClick={() => props.gameState.muted = !props.gameState.muted}>
                        {soundIcon(muted)}
                    </RoundButton>
                    <SettingsMenu training />
                    <FullScreenButton />
                    <RoundButton title={training.replay} dimmed={!canReplay} onClick={() => canReplay && props.onReplay()}>
                        {replayIcon()}
                    </RoundButton>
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
