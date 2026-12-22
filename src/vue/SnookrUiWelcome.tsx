import { defineComponent, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { HUMAN } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { getLocale, LOCALES, setLocale, texts } from '../texts/i18n';
import type { Locale } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { AVAILABLE, clockOptions, GAMES, gameList, hasRedsOption, hasTableOption, normalizeClock, normalizeReds, normalizeRules, normalizeTable, RED_COUNTS, rulesOptions, tableOptions } from './snookrGames';
import type { Discipline } from './snookrGames';
import { SnookrUiGameList } from './SnookrUiGameList';
import { SnookrUiGoldButton } from './SnookrUiGoldButton';
import { SnookrUiRaceSelector } from './SnookrUiRaceSelector';
import { SnookrUiTabs } from './SnookrUiTabs';
import { SnookrUiWelcomePreview } from './SnookrUiWelcomePreview';

export type StartMatchHandler = (discipline: Discipline, gameName: string, playerNames: [string, string], raceTo: number, reds: number, table: string, rules: string, clock: boolean, seats: [Seat, Seat]) => Promise<void>;

const DISCIPLINES: Discipline[] = ['snooker', 'pool'];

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
        const reds = ref(props.gameState.reds);
        // snooker and pool have their own tables; a value that does not fit the game falls back to its default
        const tables = reactive<Record<Discipline, string>>({ snooker: props.gameState.table, pool: props.gameState.table });
        const rules = ref(props.gameState.rules);
        const tableOf = (gameId: string): string => normalizeTable(gameId, tables[discipline.value], normalizeRules(gameId, rules.value));
        // null: as the variant plays it by default
        const clock = ref<boolean | null>(null);
        const clockOf = (gameId: string): boolean => normalizeClock(gameId, normalizeRules(gameId, rules.value), clock.value ?? undefined);
        const names = reactive<[string, string]>([props.gameState.players[0].name, props.gameState.players[1].name]);
        const hovered = ref<string | null>(null);
        const starting = ref(false);
        let hoverTimer = 0;

        onBeforeUnmount(() => window.clearTimeout(hoverTimer));

        // the default names follow the language, the names given by the players stay
        watch(getLocale, (current, previous) => {
            const [before, after] = [texts(previous).ui.defaultPlayerNames, texts(current).ui.defaultPlayerNames];
            ([0, 1] as const).forEach(index => {
                if (names[index] === before[index]) {
                    names[index] = after[index];
                }
            });
        });

        const hover = (gameId: string | null): void => {
            window.clearTimeout(hoverTimer);
            if (gameId === null) {
                hovered.value = null;
            } else {
                hoverTimer = window.setTimeout(() => hovered.value = gameId, HOVER_DELAY);
            }
        };

        const select = (gameId: string): void => {
            if (AVAILABLE[discipline.value] && !GAMES[discipline.value].find(game => game.id === gameId)?.soon) {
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
            const defaultNames = texts().ui.defaultPlayerNames;
            const playerNames: [string, string] = [
                names[0].trim() || defaultNames[0],
                names[1].trim() || defaultNames[1],
            ];
            props.onStart(discipline.value, gameId, playerNames, raceTo[discipline.value], normalizeReds(gameId, reds.value), tableOf(gameId), normalizeRules(gameId, rules.value), clockOf(gameId), [HUMAN, HUMAN]).finally(() => starting.value = false);
        };

        const renderPlayer = (index: 0 | 1) => (
            <label class={['snookr-ui-welcome__player', { 'snookr-ui-welcome__player--right': index === 1 }]}>
                {index === 0 && <span class="snookr-ui-welcome__arrow">▶</span>}
                <input
                    value={names[index]}
                    maxlength={PLAYER_NAME_MAX_LENGTH}
                    spellcheck={false}
                    aria-label={texts().ui.playerName}
                    onInput={(event: Event) => names[index] = (event.target as HTMLInputElement).value}
                    onKeydown={(event: KeyboardEvent) => event.key === 'Enter' && start()}
                />
                {index === 1 && <span class="snookr-ui-welcome__arrow"></span>}
            </label>
        );

        return () => {
            const { ui } = texts();
            const games = gameList(discipline.value);
            const available = AVAILABLE[discipline.value];
            const previewId = hovered.value ?? selected[discipline.value] ?? games[0].id;
            const preview = games.find(game => game.id === previewId) ?? games[0];
            const selectedGame = available ? selected[discipline.value] : null;

            return (
                <div class="snookr-ui-welcome">
                    <div class="snookr-ui-welcome__head">
                        <SnookrUiBar class="snookr-ui-welcome__logo">
                            <span class="snookr-ui-welcome__logo-gold snookr-ui-gold">Snookr</span>
                            <span class="snookr-ui-welcome__logo-text">{ui.tagline}</span>
                        </SnookrUiBar>
                        <div class="snookr-ui-welcome__match">
                            <SnookrUiBar class="snookr-ui-welcome__players">
                                {renderPlayer(0)}
                                <div class="snookr-ui-welcome__vs snookr-ui-gold">VS</div>
                                {renderPlayer(1)}
                            </SnookrUiBar>
                            <SnookrUiRaceSelector
                                value={raceTo[discipline.value]}
                                max={MAX_RACE_TO}
                                onSelect={value => raceTo[discipline.value] = value}
                            />
                        </div>
                        <SnookrUiTabs
                            class="snookr-ui-welcome__language"
                            aria-label={ui.language}
                            tabs={LOCALES.map(locale => ({ value: locale, label: locale }))}
                            value={getLocale()}
                            onSelect={value => setLocale(value as Locale)}
                        />
                    </div>
                    <aside class="snookr-ui-welcome__side">
                        <SnookrUiTabs
                            class="snookr-ui-welcome__tabs"
                            tabs={DISCIPLINES.map(value => ({ value, label: ui.disciplines[value] }))}
                            value={discipline.value}
                            onSelect={value => {
                                hover(null);
                                discipline.value = value as Discipline;
                            }}
                        />
                        <SnookrUiGameList
                            class="snookr-ui-welcome__list"
                            games={games}
                            selected={selected[discipline.value]}
                            available={available}
                            onHover={hover}
                            onSelect={select}
                            onStart={gameId => {
                                select(gameId);
                                start();
                            }}
                        />
                        {selectedGame && hasRedsOption(selectedGame) && (
                            <SnookrUiTabs
                                class="snookr-ui-welcome__reds"
                                tabs={RED_COUNTS.map(count => ({ value: String(count), label: ui.reds(count) }))}
                                value={String(reds.value)}
                                onSelect={value => reds.value = Number(value)}
                            />
                        )}
                        {selectedGame && rulesOptions(selectedGame).length > 0 && (
                            <SnookrUiTabs
                                class="snookr-ui-welcome__reds"
                                tabs={rulesOptions(selectedGame)}
                                value={normalizeRules(selectedGame, rules.value)}
                                onSelect={(value) => {
                                    rules.value = value;
                                    // the table and the clock the variant is usually played with
                                    tables[discipline.value] = '';
                                    clock.value = null;
                                }}
                            />
                        )}
                        {selectedGame && clockOptions(selectedGame, normalizeRules(selectedGame, rules.value)).length > 0 && (
                            <SnookrUiTabs
                                class="snookr-ui-welcome__reds"
                                tabs={clockOptions(selectedGame, normalizeRules(selectedGame, rules.value))}
                                value={clockOf(selectedGame) ? '1' : '0'}
                                onSelect={value => clock.value = value === '1'}
                            />
                        )}
                        {selectedGame && hasTableOption(selectedGame) && (
                            <SnookrUiTabs
                                class="snookr-ui-welcome__reds"
                                tabs={tableOptions(selectedGame)}
                                value={tableOf(selectedGame)}
                                onSelect={value => tables[discipline.value] = value}
                            />
                        )}
                        <SnookrUiGoldButton class="snookr-ui-welcome__play" disabled={!canStart()} onClick={start}>
                            {ui.play}
                        </SnookrUiGoldButton>
                    </aside>
                    <main class="snookr-ui-welcome__preview">
                        <SnookrUiWelcomePreview game={preview.id} reds={normalizeReds(preview.id, reds.value)} table={tableOf(preview.id)} rules={normalizeRules(preview.id, rules.value)} />
                        <div class="snookr-ui-welcome__preview-text">
                            <div class="snookr-ui-welcome__preview-name">
                                <span>{preview.name}</span>
                                {(!available || preview.soon) && <span class="snookr-ui-soon">{ui.soon}</span>}
                            </div>
                            <div class="snookr-ui-welcome__preview-description">{preview.description}</div>
                        </div>
                    </main>
                </div>
            );
        };
    },
});
