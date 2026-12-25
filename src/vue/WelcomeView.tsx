import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { useRouter } from 'vue-router';
import type { GameState } from '../match/gameState';
import { gameLocation, trainingLocation } from './gameChoices';
import type { LoadMatchHandler } from './GameView';
import { WelcomeScreen } from './WelcomeScreen';

/**
 * The welcome screen (/): coming back here ends the match; starting a game loads it and opens its address.
 */
export const WelcomeView = defineComponent({
    name: 'WelcomeView',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onStart: { type: Function as PropType<LoadMatchHandler>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const router = useRouter();

        if (props.gameState.game !== null) {
            props.onMenu();
        }

        return () => (
            <WelcomeScreen
                gameState={props.gameState}
                onStart={async (discipline, gameId, playerNames, raceTo, reds, table, rules, clock, seats, breaks) => {
                    await props.onStart(gameId, playerNames, raceTo, reds, table, rules, clock, seats, breaks);
                    await router.push(gameLocation(discipline, gameId, reds, table, rules, clock, seats, breaks));
                }}
                onTrain={(discipline, gameId, reds, table, rules) => void router.push(trainingLocation(discipline, gameId, reds, table, rules))}
            />
        );
    },
});
