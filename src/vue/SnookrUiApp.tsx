import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { SnookrUiBoard } from './SnookrUiBoard';
import { SnookrUiChoiceDialog } from './SnookrUiChoiceDialog';
import { SnookrUiMatchOver } from './SnookrUiMatchOver';
import { SnookrUiTable } from './SnookrUiTable';
import { SnookrUiWelcome } from './SnookrUiWelcome';
import type { StartMatchHandler } from './SnookrUiWelcome';

export const SnookrUiApp = defineComponent({
    name: 'SnookrUiApp',
    props: {
        gameId: { type: Number, required: true },
        gameState: { type: Object as PropType<GameState>, required: true },
        onStart: { type: Function as PropType<StartMatchHandler>, required: true },
        onMenu: { type: Function as PropType<() => void>, required: true },
        onChoose: { type: Function as PropType<(index: number) => void>, required: true },
        onConcede: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        return () => (
            <div class="snookr-ui-app">
                {props.gameState.screen === 'welcome'
                    ? <SnookrUiWelcome gameState={props.gameState} onStart={props.onStart} />
                    : [
                        <SnookrUiTable gameId={props.gameId} />,
                        <SnookrUiBoard gameState={props.gameState} onMenu={props.onMenu} onConcede={props.onConcede} />,
                        props.gameState.choice && <SnookrUiChoiceDialog choice={props.gameState.choice} onSelect={props.onChoose} />,
                        props.gameState.winner !== null && <SnookrUiMatchOver gameState={props.gameState} onMenu={props.onMenu} />,
                    ]}
            </div>
        );
    },
});
