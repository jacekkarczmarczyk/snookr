import { defineComponent, watch } from 'vue';
import type { PropType } from 'vue';
import { useRouter } from 'vue-router';
import type { GameState } from '../classes/SnookrController';
import { SnookrUiBoard } from './SnookrUiBoard';
import { SnookrUiChoiceDialog } from './SnookrUiChoiceDialog';
import { SnookrUiClaudePanel } from './SnookrUiClaudePanel';
import { SnookrUiMatchOver } from './SnookrUiMatchOver';
import { SnookrUiTable } from './SnookrUiTable';

export type LoadMatchHandler = (gameName: string, playerNames: [string, string], raceTo: number, reds: number, table: string, rules: string, clock: boolean) => Promise<void>;

/**
 * The match of the game in the address (/game/snooker/regular). Opened directly (e.g. after a refresh) it starts a
 * new match with the last players' names; the table is shown once the game is loaded.
 */
export const SnookrUiGameView = defineComponent({
    name: 'SnookrUiGameView',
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
        onStart: { type: Function as PropType<LoadMatchHandler>, required: true },
        onChoose: { type: Function as PropType<(index: number) => void>, required: true },
        onConcede: { type: Function as PropType<() => void>, required: true },
        onExtendShotClock: { type: Function as PropType<() => void>, required: true },
        /** Asks in the dialog whether to end the match */
        onConfirmLeave: { type: Function as PropType<() => Promise<boolean>>, required: true },
    },
    setup(props) {
        const router = useRouter();
        const toMenu = (): void => void router.push({ name: 'welcome' });
        const menu = (): void => void props.onConfirmLeave().then(leave => leave && toMenu());

        const isLoaded = (): boolean => props.gameState.game === props.game && props.gameState.reds === props.reds
            && props.gameState.table === props.table && props.gameState.rules === props.rules && props.gameState.clock === props.clock;

        watch(() => [props.game, props.reds, props.table, props.rules, props.clock] as const, ([game, reds, table, rules, clock]) => {
            if (!isLoaded()) {
                const [player0, player1] = props.gameState.players;
                void props.onStart(game, [player0.name, player1.name], props.gameState.raceTo, reds, table, rules, clock);
            }
        }, { immediate: true });

        return () => isLoaded() && [
            <SnookrUiTable gameId={props.gameId} />,
            <SnookrUiBoard gameState={props.gameState} onMenu={menu} onConcede={props.onConcede} onExtendShotClock={props.onExtendShotClock} />,
            import.meta.env.DEV && <SnookrUiClaudePanel gameState={props.gameState} />,
            props.gameState.choice && <SnookrUiChoiceDialog choice={props.gameState.choice} onSelect={props.onChoose} />,
            props.gameState.winner !== null && <SnookrUiMatchOver gameState={props.gameState} onMenu={toMenu} />,
        ];
    },
});
