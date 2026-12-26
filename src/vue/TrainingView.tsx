import { defineComponent, watch } from 'vue';
import type { PropType } from 'vue';
import { useRouter } from 'vue-router';
import type { GameState } from '../match/gameState';
import type { Training } from '../match/Training';
import { ChoiceDialog } from './ChoiceDialog';
import { PhysicsPanel } from './PhysicsPanel';
import { ShotReplayBar } from './ShotReplayBar';
import { TableView } from './TableView';
import { TrainingBoard } from './TrainingBoard';
import { TrainingToast } from './TrainingToast';

/** The training on the table of the game in the address (/training/pool/8ball), SNKR-225; a refresh opens it anew. */
export const TrainingView = defineComponent({
    name: 'TrainingView',
    props: {
        gameId: { type: Number, required: true },
        gameState: { type: Object as PropType<GameState>, required: true },
        training: { type: Object as PropType<Training>, required: true },
        game: { type: String, required: true },
        reds: { type: Number, required: true },
        table: { type: String, required: true },
        /** The variant of the rules: only for the look of the balls and their rack */
        rules: { type: String, required: true },
        onTrain: { type: Function as PropType<(game: string, reds: number, table: string, rules: string) => Promise<void>>, required: true },
        /** The shots since the beginning played again, one after another */
        onReplay: { type: Function as PropType<() => void>, required: true },
        onPauseReplay: { type: Function as PropType<(paused: boolean) => void>, required: true },
        /** The shot before the one played now, or the next one */
        onStepReplay: { type: Function as PropType<(by: -1 | 1) => void>, required: true },
        onEndReplay: { type: Function as PropType<() => void>, required: true },
        onChoose: { type: Function as PropType<(index: number) => void>, required: true },
        /** Asks in the dialog whether to end the training */
        onConfirmLeave: { type: Function as PropType<() => Promise<boolean>>, required: true },
    },
    setup(props) {
        const router = useRouter();
        const isLoaded = (): boolean => props.gameState.training !== null && props.gameState.game === props.game
            && props.gameState.reds === props.reds && props.gameState.table === props.table && props.gameState.rules === props.rules;

        watch(() => [props.game, props.reds, props.table, props.rules] as const, options => {
            if (!isLoaded()) {
                void props.onTrain(...options);
            }
        }, { immediate: true });

        const toMenu = (): void => void router.push({ name: 'welcome' });
        const menu = (): void => void props.onConfirmLeave().then(leave => leave && toMenu());
        // the test shots of the panel of the physics are trials already here
        const nothing = (): void => undefined;

        /** The cue is shown, the balls roll, or the next shot is still to come */
        const isReplaying = (): boolean => {
            const { training, currentGameState: { playing, shooting } } = props.gameState;
            return !!training?.replay && (playing || shooting || training.replay.shot < training.replay.of);
        };

        return () => isLoaded() && [
            <TableView gameId={props.gameId} />,
            <TrainingBoard gameState={props.gameState} training={props.training} onReplay={props.onReplay} onMenu={menu} />,
            <TrainingToast said={props.gameState.training?.said ?? null} onGone={() => props.training.tell('')} />,
            props.gameState.training?.replay && <ShotReplayBar shots={props.gameState.training.replay} playing={isReplaying()} paused={props.gameState.shotReplayPaused} onPause={props.onPauseReplay} onStep={props.onStepReplay} onReplay={props.onReplay} onStop={props.onEndReplay} />,
            <PhysicsPanel gameState={props.gameState} onStartTrial={nothing} onEndTrial={nothing} />,
            props.gameState.choice && <ChoiceDialog choice={props.gameState.choice} onSelect={props.onChoose} />,
        ];
    },
});
