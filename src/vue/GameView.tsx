import { defineComponent, watch } from 'vue';
import type { PropType } from 'vue';
import { useRouter } from 'vue-router';
import type { BreakOrder, GameState } from '../match/gameState';
import { isClaudeSeat, sameSeats, seatParam } from '../players/seats';
import type { Seat } from '../players/seats';
import { defaultPlayerName } from './gameChoices';
import { ScoreBoard } from './ScoreBoard';
import { ChoiceDialog } from './ChoiceDialog';
import { ClaudeConnect } from './ClaudeConnect';
import { ClaudeHeld } from './ClaudeHeld';
import { CommentatorVoice } from './CommentatorVoice';
import { FrameOverScreen } from './FrameOverScreen';
import { MatchOverScreen } from './MatchOverScreen';
import { PhysicsPanel } from './PhysicsPanel';
import { ShotReplayBar } from './ShotReplayBar';
import { TableView } from './TableView';

export type LoadMatchHandler = (gameName: string, playerNames: [string, string], raceTo: number, reds: number, table: string, rules: string, clock: boolean, seats: [Seat, Seat], breaks: BreakOrder) => Promise<void>;

/**
 * The match of the game in the address (/game/snooker/regular). Opened directly (e.g. after a refresh) it starts a
 * new match with the last players' names; the table is shown once the game is loaded.
 */
export const GameView = defineComponent({
    name: 'GameView',
    props: {
        gameId: { type: Number, required: true },
        gameState: { type: Object as PropType<GameState>, required: true },
        game: { type: String, required: true },
        /** Number of reds from the address (?reds=6) */
        reds: { type: Number, required: true },
        /** Table from the address (?table=9p) */
        table: { type: String, required: true },
        /** Variant of the rules from the address (?rules=english) */
        rules: { type: String, required: true },
        /** The match is played with the shot clock (?clock=1, pool games) */
        clock: { type: Boolean, required: true },
        /** Who plays for the players, from the address (?p1=claude:pro) */
        seats: { type: Array as unknown as PropType<[Seat, Seat]>, required: true },
        /** Who breaks the next frame (?breaks=winner, else in turn) */
        breaks: { type: String as PropType<BreakOrder>, required: true },
        onStart: { type: Function as PropType<LoadMatchHandler>, required: true },
        onChoose: { type: Function as PropType<(index: number) => void>, required: true },
        onConcede: { type: Function as PropType<() => void>, required: true },
        onExtendShotClock: { type: Function as PropType<() => void>, required: true },
        onHoldClaude: { type: Function as PropType<(held: boolean) => void>, required: true },
        /** The match stands while the table is tried, then goes on (SNKR-190) */
        onStartTrial: { type: Function as PropType<() => void>, required: true },
        onEndTrial: { type: Function as PropType<() => void>, required: true },
        /** The last shot played again (SNKR-163), ended by onEndTrial */
        onReplayShot: { type: Function as PropType<() => void>, required: true },
        onPauseReplay: { type: Function as PropType<(paused: boolean) => void>, required: true },
        /** Asks in the dialog whether to end the match */
        onConfirmLeave: { type: Function as PropType<() => Promise<boolean>>, required: true },
        /** The players go on from the end of a frame to the next one */
        onContinueMatch: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const router = useRouter();
        const toMenu = (): void => void router.push({ name: 'welcome' });
        const menu = (): void => void props.onConfirmLeave().then(leave => leave && toMenu());
        /** The same match once more: the names, the frames and the address stay (SNKR-97) */
        const playAgain = (): void => {
            const { players, raceTo } = props.gameState;
            void props.onStart(props.game, [players[0].name, players[1].name], raceTo, props.reds, props.table, props.rules, props.clock, props.seats, props.breaks);
        };

        /** The name of Claude when the question is Claude's to answer (the buttons wait for it), otherwise null */
        const claudeDecider = (): string | null => {
            const decider = props.gameState.choice?.decider;
            return decider !== undefined && decider !== null && isClaudeSeat(props.gameState.seats[decider]) ? props.gameState.players[decider].name : null;
        };

        /** The last shot is played again: the end of the frame or of the match waits */
        const shotAgain = (): boolean => props.gameState.trial === 'again';

        const isLoaded = (): boolean => !props.gameState.training && props.gameState.game === props.game && props.gameState.reds === props.reds
            && props.gameState.table === props.table && props.gameState.rules === props.rules && props.gameState.clock === props.clock
            && sameSeats(props.gameState.seats, props.seats) && props.gameState.breaks === props.breaks;

        watch(() => [props.game, props.reds, props.table, props.rules, props.clock, props.seats.map(seatParam).join(), props.breaks] as const, ([game, reds, table, rules, clock, , breaks]) => {
            if (!isLoaded()) {
                // the last names; the default ones follow the seats (Claude in the address after a refresh)
                const name = (index: 0 | 1): string => {
                    const last = props.gameState.players[index].name;
                    return last === defaultPlayerName(index, props.gameState.seats) ? defaultPlayerName(index, props.seats) : last;
                };
                void props.onStart(game, [name(0), name(1)], props.gameState.raceTo, reds, table, rules, clock, props.seats, breaks);
            }
        }, { immediate: true });

        return () => isLoaded() && [
            <TableView gameId={props.gameId} />,
            <ScoreBoard gameState={props.gameState} onMenu={menu} onConcede={props.onConcede} onExtendShotClock={props.onExtendShotClock} onHoldClaude={props.onHoldClaude} onReplayShot={props.onReplayShot} />,
            shotAgain()
                ? <ShotReplayBar playing={props.gameState.currentGameState.playing || props.gameState.currentGameState.shooting} paused={props.gameState.shotReplayPaused} onPause={props.onPauseReplay} onReplay={props.onReplayShot} onStop={props.onEndTrial} />
                : <ClaudeHeld gameState={props.gameState} onRelease={() => props.onHoldClaude(false)} />,
            <CommentatorVoice gameState={props.gameState} />,
            <ClaudeConnect gameState={props.gameState} />,
            <PhysicsPanel gameState={props.gameState} onStartTrial={props.onStartTrial} onEndTrial={props.onEndTrial} />,
            props.gameState.choice && <ChoiceDialog choice={props.gameState.choice} waitingFor={claudeDecider()} onSelect={props.onChoose} />,
            props.gameState.frameOver && !shotAgain() && <FrameOverScreen gameState={props.gameState} frameOver={props.gameState.frameOver} onContinue={props.onContinueMatch} onReplayShot={props.onReplayShot} />,
            props.gameState.winner !== null && !shotAgain() && <MatchOverScreen gameState={props.gameState} onMenu={toMenu} onPlayAgain={playAgain} onReplayShot={props.onReplayShot} />,
        ];
    },
});
