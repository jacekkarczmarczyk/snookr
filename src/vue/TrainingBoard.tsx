import { defineComponent, inject, onBeforeUnmount, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import { TRAINING_CLAUDE } from '../claude/trainingConnection';
import type { AskedShot, GameState } from '../match/gameState';
import type { Training } from '../match/Training';
import { texts } from '../texts/i18n';
import { AskDialog } from './AskDialog';
import { BallPicture } from './BallPicture';
import { Bar } from './Bar';
import { FullScreenButton } from './FullScreenButton';
import { robotIcon } from './robotIcon';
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
        /** Claude may see the table and play on it (SNKR-233); null: it cannot be connected here */
        const claude = inject(TRAINING_CLAUDE, null);

        /** The dialog with the words for Claude is open (SNKR-237) */
        const writing = ref(false);
        const send = (): void => {
            writing.value = false;
            props.training.sendAsked();
        };

        /** The shots are played again: the table is only watched */
        const replayed = (): boolean => !!props.gameState.training?.replay;

        /** The table is not the user's: the shots are played again, or Claude is to play the one asked for */
        const isWatched = (): boolean => replayed() || (props.gameState.training?.asked?.stage ?? 'pointing') !== 'pointing';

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

        const turnClaude = (on: boolean): void => {
            props.training.ask(false);
            claude!.turn(on);
        };

        /** In the place of the balls beside the table: the shot pointed at for Claude (SNKR-233) */
        const askedShot = (stage: AskedShot['stage']) => {
            const { training } = texts().ui;
            const { ball = null, pocket = null, through = [] } = props.training.askedLook() ?? {};
            return (
                <div class="snookr-ui-board__tab snookr-ui-training__off snookr-ui-training__asked">
                    {ball ? <BallPicture look={ball} size={BALL_SIZE} /> : <span>{stage === 'pointing' && !pocket ? training.askPoint : training.askAny}</span>}
                    {pocket && <span>→ {training.askTo(pocket)}</span>}
                    {ball && through.length > 0 && [<span>{training.askThrough}</span>, ...through.map(look => <BallPicture look={look} size={BALL_SIZE} />)]}
                    <button type="button" class="is-main" title={training.askSendHint} disabled={stage !== 'pointing'} onClick={() => writing.value = true}>{training.askSend}</button>
                    <button type="button" onClick={() => props.training.ask(false)}>{training.askCancel}</button>
                    {stage !== 'pointing' && <span role="status">{stage === 'taken' ? (props.gameState.training?.asked?.byGame ? training.askSearched : training.askTaken) : props.gameState.training?.claudeListens ? training.askSent : training.askNobody}</span>}
                </div>
            );
        };

        return () => {
            const { training, menu } = texts().ui;
            const { muted, currentGameState } = props.gameState;
            const balls = off();
            const watched = isWatched();
            const asked = replayed() ? null : props.gameState.training?.asked;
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
                            {claude && (
                                <button type="button" title={claude.state.on ? training.askHint : training.askOff} aria-pressed={!!asked} disabled={!claude.state.on || !!asked || watched || currentGameState.playing} onClick={() => props.training.ask(true)}>{training.ask}</button>
                            )}
                        </Bar>
                        {asked ? askedShot(asked.stage) : <div class="snookr-ui-board__tab snookr-ui-training__off">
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
                        </div>}
                    </div>
                    {writing.value && asked?.stage === 'pointing' && <AskDialog asked={asked} onSend={send} onClose={() => writing.value = false} />}
                    <SpinnerBall spinPower={props.gameState.spinPower} played={props.gameState.currentGameState.playing} />
                    {claude && (
                        <RoundButton title={claude.state.on ? training.claudeOn : training.claudeOff} dimmed={!claude.state.on} onClick={() => turnClaude(!claude.state.on)}>
                            {robotIcon(24)}
                        </RoundButton>
                    )}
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
