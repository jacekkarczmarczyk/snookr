import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { SnookrUiBoard } from './SnookrUiBoard';
import { SnookrUiTable } from './SnookrUiTable';

export const SnookrUiApp = defineComponent({
    name: 'SnookrUiApp',
    props: {
        gameId: { type: Number, required: true },
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        return () => (
            <div class="snookr-ui-app">
                <SnookrUiTable gameId={props.gameId} />
                <SnookrUiBoard gameState={props.gameState} />
            </div>
        );
    },
});
