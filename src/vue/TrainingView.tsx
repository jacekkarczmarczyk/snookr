import { defineComponent, watch } from 'vue';
import type { PropType } from 'vue';
import { useRouter } from 'vue-router';
import type { GameState } from '../match/gameState';
import type { Training } from '../match/Training';
import { PhysicsPanel } from './PhysicsPanel';
import { TableView } from './TableView';
import { TrainingBoard } from './TrainingBoard';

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

        // the test shots of the panel of the physics are trials already here
        const nothing = (): void => undefined;

        return () => isLoaded() && [
            <TableView gameId={props.gameId} />,
            <TrainingBoard gameState={props.gameState} training={props.training} onMenu={() => void router.push({ name: 'welcome' })} />,
            <PhysicsPanel gameState={props.gameState} onStartTrial={nothing} onEndTrial={nothing} />,
        ];
    },
});
