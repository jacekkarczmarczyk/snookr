import { defineComponent, onBeforeUnmount, reactive, ref } from 'vue';
import type { PropType } from 'vue';
import { DEFAULT_PLAYER_NAMES } from '../classes/SnookrController';
import type { GameState } from '../classes/SnookrController';
import { SnookrUiWelcomePreview } from './SnookrUiWelcomePreview';

export type StartMatchHandler = (gameName: string, playerNames: [string, string], raceTo: number) => Promise<void>;

type Discipline = 'snooker' | 'pool';

interface WelcomeGame {
    id: string;
    name: string;
    description: string;
}

const GAMES: Record<Discipline, WelcomeGame[]> = {
    snooker: [
        { id: 'regular', name: 'Klasyczny', description: '15 czerwonych, standardowe bile' },
        { id: 'real', name: 'Turniejowy', description: 'Małe bile w proporcjach prawdziwego stołu' },
        { id: 'arcade', name: 'Arcade', description: '10 czerwonych, duże bile, dłużej się toczą' },
        { id: 'funky', name: 'Funky', description: 'Ogromne łuzy narożne, 10 czerwonych' },
        { id: 'black', name: 'Czarna bila', description: 'Tylko biała i czarna, pojedynek na jedną bilę' },
    ],
    // not implemented yet: shown as "coming soon"
    pool: [
        { id: '8ball', name: '8-ball', description: 'Pełne kontra połówki, na koniec ósemka' },
        { id: '9ball', name: '9-ball', description: 'Najpierw zawsze najniższa, wygrywa dziewiątka' },
        { id: '10ball', name: '10-ball', description: 'Jak 9-ball, ale z zapowiadaniem uderzeń' },
        { id: '10ball-ne', name: 'No early ten', description: '10-ball: wcześnie wbita dziesiątka wraca na stół' },
        { id: 'onepocket', name: 'One pocket', description: 'Każdy gracz wbija tylko do swojej łuzy' },
        { id: 'bank', name: 'Bank pool', description: 'Liczą się tylko bile wbite od bandy' },
        { id: 'straight', name: 'Straight pool', description: '14.1: każda bila to punkt, gra do 100' },
    ],
};

const AVAILABLE: Record<Discipline, boolean> = { snooker: true, pool: false };
const MAX_RACE_TO = 11;
const POOL_DEFAULT_RACE_TO = 5;
const PLAYER_NAME_MAX_LENGTH = 18;

/**
 * Hovering over the list shows the game in the preview after a short delay, so that moving the mouse across the list
 * does not render every table on the way.
 */
const HOVER_DELAY = 120;

export const SnookrUiWelcome = defineComponent({
    name: 'SnookrUiWelcome',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onStart: { type: Function as PropType<StartMatchHandler>, required: true },
    },
    setup(props) {
        const discipline = ref<Discipline>('snooker');
        const selected = reactive<Record<Discipline, string | null>>({ snooker: GAMES.snooker[0].id, pool: null });
        const raceTo = reactive<Record<Discipline, number>>({ snooker: props.gameState.raceTo, pool: POOL_DEFAULT_RACE_TO });
        const names = reactive<[string, string]>([props.gameState.players[0].name, props.gameState.players[1].name]);
        const hovered = ref<string | null>(null);
        const starting = ref(false);
        let hoverTimer = 0;

        onBeforeUnmount(() => window.clearTimeout(hoverTimer));

        const hover = (gameId: string | null): void => {
            window.clearTimeout(hoverTimer);
            if (gameId === null) {
                hovered.value = null;
            } else {
                hoverTimer = window.setTimeout(() => hovered.value = gameId, HOVER_DELAY);
            }
        };

        const select = (gameId: string): void => {
            if (AVAILABLE[discipline.value]) {
                selected[discipline.value] = gameId;
            }
        };

        const canStart = (): boolean => AVAILABLE[discipline.value] && !!selected[discipline.value] && !starting.value;

        const start = (): void => {
            const gameId = selected[discipline.value];
            if (!canStart() || !gameId) {
                return;
            }
            starting.value = true;
            const playerNames: [string, string] = [
                names[0].trim() || DEFAULT_PLAYER_NAMES[0],
                names[1].trim() || DEFAULT_PLAYER_NAMES[1],
            ];
            props.onStart(gameId, playerNames, raceTo[discipline.value]).finally(() => starting.value = false);
        };

        const renderPlayer = (index: 0 | 1) => (
            <label class={['snookr-ui-welcome__player', { 'snookr-ui-welcome__player--right': index === 1 }]}>
                {index === 0 && <span class="snookr-ui-welcome__arrow">▶</span>}
                <input
                    value={names[index]}
                    maxlength={PLAYER_NAME_MAX_LENGTH}
                    spellcheck={false}
                    aria-label="Imię gracza"
                    onInput={(event: Event) => names[index] = (event.target as HTMLInputElement).value}
                    onKeydown={(event: KeyboardEvent) => event.key === 'Enter' && start()}
                />
                {index === 1 && <span class="snookr-ui-welcome__arrow"></span>}
            </label>
        );

        const renderRace = () => {
            const value = raceTo[discipline.value];
            return (
                <div class="snookr-ui-welcome__race">
                    <span class="snookr-ui-welcome__race-label">Race to</span>
                    <b class="snookr-ui-welcome__race-number">{value}</b>
                    <div class="snookr-ui-welcome__dots">
                        {Array.from({ length: MAX_RACE_TO }, (_, i) => i + 1).map(n => (
                            <button
                                type="button"
                                class={{ 'is-on': n <= value }}
                                aria-label={`Race to ${n}`}
                                onClick={() => raceTo[discipline.value] = n}
                            />
                        ))}
                    </div>
                </div>
            );
        };

        const renderRow = (game: WelcomeGame) => {
            const available = AVAILABLE[discipline.value];
            return (
                <div
                    class={['snookr-ui-welcome__row', {
                        'is-selected': selected[discipline.value] === game.id,
                        'is-disabled': !available,
                    }]}
                    tabindex={0}
                    onMouseenter={() => hover(game.id)}
                    onClick={() => select(game.id)}
                    onDblclick={() => {
                        select(game.id);
                        start();
                    }}
                    onKeydown={(event: KeyboardEvent) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            select(game.id);
                        }
                    }}
                >
                    <div class="snookr-ui-welcome__row-text">
                        <div class="snookr-ui-welcome__row-name">{game.name}</div>
                        <div class="snookr-ui-welcome__row-description">{game.description}</div>
                    </div>
                    {!available && <span class="snookr-ui-welcome__soon">Wkrótce</span>}
                </div>
            );
        };

        return () => {
            const games = GAMES[discipline.value];
            const previewId = hovered.value ?? selected[discipline.value] ?? games[0].id;
            const preview = games.find(game => game.id === previewId) ?? games[0];

            return (
                <div class="snookr-ui-welcome">
                    <div class="snookr-ui-welcome__head">
                        <div class="snookr-ui-welcome__logo snookr-ui-welcome__bar">
                            <span class="snookr-ui-welcome__logo-gold snookr-ui-welcome__gold">Snookr</span>
                            <span class="snookr-ui-welcome__logo-text">Snooker · Bilard</span>
                        </div>
                        <div class="snookr-ui-welcome__match">
                            <div class="snookr-ui-welcome__players snookr-ui-welcome__bar">
                                {renderPlayer(0)}
                                <div class="snookr-ui-welcome__vs snookr-ui-welcome__gold">VS</div>
                                {renderPlayer(1)}
                            </div>
                            {renderRace()}
                        </div>
                    </div>
                    <aside class="snookr-ui-welcome__side">
                        <div class="snookr-ui-welcome__tabs snookr-ui-welcome__bar">
                            {(['snooker', 'pool'] as const).map(tab => (
                                <button
                                    type="button"
                                    class={{ 'is-active': discipline.value === tab }}
                                    onClick={() => {
                                        hover(null);
                                        discipline.value = tab;
                                    }}
                                >
                                    {tab === 'snooker' ? 'Snooker' : 'Bilard'}
                                </button>
                            ))}
                        </div>
                        <div class="snookr-ui-welcome__list" onMouseleave={() => hover(null)}>
                            {games.map(renderRow)}
                        </div>
                        <button
                            type="button"
                            class={['snookr-ui-welcome__play snookr-ui-welcome__gold', { 'is-off': !canStart() }]}
                            disabled={!canStart()}
                            onClick={start}
                        >
                            Graj
                        </button>
                    </aside>
                    <main class="snookr-ui-welcome__preview">
                        <SnookrUiWelcomePreview game={preview.id} />
                        <div class="snookr-ui-welcome__preview-text">
                            <div class="snookr-ui-welcome__preview-name">
                                <span>{preview.name}</span>
                                {!AVAILABLE[discipline.value] && <span class="snookr-ui-welcome__soon">Wkrótce</span>}
                            </div>
                            <div class="snookr-ui-welcome__preview-description">{preview.description}</div>
                        </div>
                    </main>
                </div>
            );
        };
    },
});
