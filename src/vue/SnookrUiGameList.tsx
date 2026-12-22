import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import { texts } from '../texts/i18n';

export interface SnookrUiGame {
    id: string;
    name: string;
    description: string;
    /** Not implemented yet: shown as "coming soon" */
    soon?: boolean;
}

/**
 * List of the games on the welcome screen; games that are not available yet are shown as "coming soon".
 */
export const SnookrUiGameList = defineComponent({
    name: 'SnookrUiGameList',
    props: {
        games: { type: Array as PropType<SnookrUiGame[]>, required: true },
        selected: { type: String as PropType<string | null>, default: null },
        available: Boolean,
        /** Game under the mouse, null when the mouse leaves the list */
        onHover: { type: Function as PropType<(gameId: string | null) => void>, required: true },
        onSelect: { type: Function as PropType<(gameId: string) => void>, required: true },
        /** Double click: select and start */
        onStart: { type: Function as PropType<(gameId: string) => void>, required: true },
    },
    setup(props) {
        const renderRow = (game: SnookrUiGame) => (
            <div
                class={['snookr-ui-game-list__row', {
                    'is-selected': props.selected === game.id,
                    'is-disabled': !props.available || game.soon,
                }]}
                tabindex={0}
                onMouseenter={() => props.onHover(game.id)}
                onClick={() => props.onSelect(game.id)}
                onDblclick={() => props.onStart(game.id)}
                onKeydown={(event: KeyboardEvent) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        props.onSelect(game.id);
                    }
                }}
            >
                <div class="snookr-ui-game-list__row-text">
                    <div class="snookr-ui-game-list__row-name">{game.name}</div>
                    <div class="snookr-ui-game-list__row-description">{game.description}</div>
                </div>
                {(!props.available || game.soon) && <span class="snookr-ui-soon">{texts().ui.soon}</span>}
            </div>
        );

        return () => (
            <div class="snookr-ui-game-list" onMouseleave={() => props.onHover(null)}>
                {props.games.map(renderRow)}
            </div>
        );
    },
});
