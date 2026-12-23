import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { useRouter } from 'vue-router';
import type { GameState } from '../classes/SnookrController';
import { gameLocation } from './snookrGames';
import type { LoadMatchHandler } from './SnookrUiGameView';
import { SnookrUiWelcome } from './SnookrUiWelcome';

/**
 * The welcome screen (/): coming back here ends the match; starting a game loads it and opens its address.
 */
export const SnookrUiWelcomeView = defineComponent({
    name: 'SnookrUiWelcomeView',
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
            <SnookrUiWelcome
                gameState={props.gameState}
                onStart={async (discipline, gameId, playerNames, raceTo, reds, table, rules, clock, seats, breaks) => {
                    await props.onStart(gameId, playerNames, raceTo, reds, table, rules, clock, seats, breaks);
                    await router.push(gameLocation(discipline, gameId, reds, table, rules, clock, seats, breaks));
                }}
            />
        );
    },
});
