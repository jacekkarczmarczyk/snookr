import { defineComponent, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { BREAK_ORDERS } from '../classes/SnookrController';
import type { BreakOrder, GameState } from '../classes/SnookrController';
import { HUMAN, isClaudeSeat } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { CLAUDE_LEVEL_IDS } from '../claude/levels';
import type { ClaudeLevelId } from '../claude/levels';
import { getLocale, LOCALES, setLocale, texts } from '../texts/i18n';
import type { Locale } from '../texts/i18n';
import { SnookrUiBar } from './SnookrUiBar';
import { awayClaudes, SnookrUiClaudeConnectDialog } from './SnookrUiClaudeConnect';
import type { AwayClaude } from './SnookrUiClaudeConnect';
import { AVAILABLE, clockOptions, defaultPlayerName, GAMES, gameList, hasRedsOption, hasTableOption, normalizeClock, normalizeReds, normalizeRules, normalizeTable, RED_COUNTS, rulesOptions, tableOptions } from './snookrGames';
import type { Discipline } from './snookrGames';
import { SnookrUiGameList } from './SnookrUiGameList';
import { loadLastGame, MAX_RACE_TO } from './lastGame';
import { SnookrUiGoldButton } from './SnookrUiGoldButton';
import { SnookrUiRaceSelector } from './SnookrUiRaceSelector';
import { SnookrUiTabs } from './SnookrUiTabs';
import { SnookrUiWelcomePreview } from './SnookrUiWelcomePreview';

export type StartMatchHandler = (discipline: Discipline, gameName: string, playerNames: [string, string], raceTo: number, reds: number, table: string, rules: string, clock: boolean, seats: [Seat, Seat], breaks: BreakOrder) => Promise<void>;

const DISCIPLINES: Discipline[] = ['snooker', 'pool'];

const POOL_DEFAULT_RACE_TO = 5;
const PLAYER_NAME_MAX_LENGTH = 18;

/**
 * Hovering over the list shows the game in the preview after a short delay, so that moving the mouse across the list
 * does not render every table on the way.
 */
const HOVER_DELAY = 120;

/** Claude can play only in the dev build: its API and the bridge (src/claude) are there only */
const CLAUDE_AVAILABLE = import.meta.env.DEV;

const PersonIcon = () => (
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="4" fill="currentColor" />
        <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" fill="currentColor" />
    </svg>
);

/** A chip (a computer player), not a logo */
const ChipIcon = () => (
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="6" y="6" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2" />
        <rect x="10" y="10" width="4" height="4" fill="currentColor" />
        <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" stroke="currentColor" stroke-width="2" />
    </svg>
);

export const SnookrUiWelcome = defineComponent({
    name: 'SnookrUiWelcome',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onStart: { type: Function as PropType<StartMatchHandler>, required: true },
    },
    setup(props) {
        // the last match started: its game and options (SNKR-114)
        const last = loadLastGame();
        const ofLast = <T,>(value: T | null | undefined): Partial<Record<Discipline, T>> => last && value !== null && value !== undefined ? { [last.discipline]: value } : {};
        const discipline = ref<Discipline>(last?.discipline ?? 'snooker');
        const selected = reactive<Record<Discipline, string | null>>({ snooker: GAMES.snooker[0].id, pool: null, ...ofLast(last?.game) });
        const raceTo = reactive<Record<Discipline, number>>({ snooker: props.gameState.raceTo, pool: POOL_DEFAULT_RACE_TO, ...ofLast(last?.raceTo) });
        const reds = ref(last?.reds ?? props.gameState.reds);
        // snooker and pool have their own tables; a value that does not fit the game falls back to its default
        const tables = reactive<Record<Discipline, string>>({ snooker: props.gameState.table, pool: props.gameState.table, ...ofLast(last?.table) });
        const rules = ref(last?.rules ?? props.gameState.rules);
        const tableOf = (gameId: string): string => normalizeTable(gameId, tables[discipline.value], normalizeRules(gameId, rules.value));
        // null: as the variant plays it by default
        const clock = ref<boolean | null>(last?.clock ?? null);
        const clockOf = (gameId: string): boolean => normalizeClock(gameId, normalizeRules(gameId, rules.value), clock.value ?? undefined);
        const breaks = ref<BreakOrder>(last?.breaks ?? 'alternate');
        // Claude plays only in the dev build (its API, src/claude)
        const seats = reactive<[Seat, Seat]>(!CLAUDE_AVAILABLE ? [HUMAN, HUMAN] : last ? last.seats : [props.gameState.seats[0], props.gameState.seats[1]]);
        const names = reactive<[string, string]>(last
            ? [last.names[0] ?? defaultPlayerName(0, seats), last.names[1] ?? defaultPlayerName(1, seats)]
            : [props.gameState.players[0].name, props.gameState.players[1].name]);
        /** The player whose list of the levels of Claude is open */
        const levelMenu = ref<0 | 1 | null>(null);
        const hovered = ref<string | null>(null);
        const starting = ref(false);
        let hoverTimer = 0;

        const closeLevelMenu = (event: Event): void => {
            const target = event.target as Element | null;
            if (event instanceof KeyboardEvent ? event.key === 'Escape' : !target?.closest('.snookr-ui-welcome__levels, .snookr-ui-welcome__level, .snookr-ui-welcome__seat')) {
                levelMenu.value = null;
            }
        };
        onMounted(() => {
            window.addEventListener('mousedown', closeLevelMenu);
            window.addEventListener('keydown', closeLevelMenu);
        });
        onBeforeUnmount(() => {
            window.clearTimeout(hoverTimer);
            window.removeEventListener('mousedown', closeLevelMenu);
            window.removeEventListener('keydown', closeLevelMenu);
        });

        const defaultName = (index: 0 | 1): string => defaultPlayerName(index, seats);

        /** A new seat; the default names follow it, the names given by the players stay */
        const setSeat = (index: 0 | 1, seat: Seat): void => {
            const before = [defaultName(0), defaultName(1)];
            seats[index] = seat;
            ([0, 1] as const).forEach(player => {
                if (!names[player].trim() || names[player] === before[player]) {
                    names[player] = defaultName(player);
                }
            });
        };

        const toggleSeat = (index: 0 | 1): void => {
            const claude = !isClaudeSeat(seats[index]);
            setSeat(index, claude ? { kind: 'claude', level: 'club' } : HUMAN);
            levelMenu.value = claude ? index : null;
        };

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

        const playerNames = (): [string, string] => [names[0].trim() || defaultName(0), names[1].trim() || defaultName(1)];

        /** The players of Claude no session of Claude Code plays for yet (SNKR-102) */
        const away = (): AwayClaude[] => CLAUDE_AVAILABLE ? awayClaudes({ seats, claudeConnection: props.gameState.claudeConnection }, playerNames()) : [];
        /** The dialog before the match is open: the match starts once Claude is connected */
        const connecting = ref(false);
        watch(() => connecting.value && away().length === 0, ready => {
            if (ready) {
                connecting.value = false;
                launch();
            }
        });

        const start = (): void => {
            if (!canStart() || !selected[discipline.value]) {
                return;
            }
            if (away().length) {
                connecting.value = true;
                return;
            }
            launch();
        };

        const launch = (): void => {
            const gameId = selected[discipline.value];
            if (!canStart() || !gameId) {
                return;
            }
            starting.value = true;
            props.onStart(discipline.value, gameId, playerNames(), raceTo[discipline.value], normalizeReds(gameId, reds.value), tableOf(gameId), normalizeRules(gameId, rules.value), clockOf(gameId), [seats[0], seats[1]], breaks.value).finally(() => starting.value = false);
        };

        /** The levels of Claude with what they mean (mock SNKR-42, variant B) */
        const renderLevels = (index: 0 | 1, current: ClaudeLevelId) => {
            const { claude } = texts().ui;
            return (
                <div class={['snookr-ui-welcome__levels', { 'snookr-ui-welcome__levels--right': index === 1 }]} role="menu">
                    {CLAUDE_LEVEL_IDS.map(level => (
                        <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={level === current}
                            class={{ 'is-active': level === current }}
                            onClick={() => {
                                setSeat(index, { kind: 'claude', level });
                                levelMenu.value = null;
                            }}
                        >
                            {claude.levels[level]}
                            <small>{claude.levelHints[level]}</small>
                        </button>
                    ))}
                </div>
            );
        };

        const renderPlayer = (index: 0 | 1) => {
            const seat = seats[index];
            const { ui } = texts();
            const arrow = <span class="snookr-ui-welcome__arrow">{index === 0 ? '▶' : ''}</span>;
            // a human or Claude: next to the arrow (mock SNKR-42, variant B)
            const toggle = CLAUDE_AVAILABLE && (
                <button
                    type="button"
                    class={['snookr-ui-welcome__seat', { 'snookr-ui-welcome__seat--claude': isClaudeSeat(seat) }]}
                    title={isClaudeSeat(seat) ? ui.claude.claudePlays : ui.claude.humanPlays}
                    aria-label={isClaudeSeat(seat) ? ui.claude.claudePlays : ui.claude.humanPlays}
                    onClick={() => toggleSeat(index)}
                >
                    {isClaudeSeat(seat) ? <ChipIcon /> : <PersonIcon />}
                </button>
            );
            return (
                <div class={['snookr-ui-welcome__player', { 'snookr-ui-welcome__player--right': index === 1 }]}>
                    {index === 0 && [arrow, toggle]}
                    <div class="snookr-ui-welcome__name">
                        <input
                            value={names[index]}
                            maxlength={PLAYER_NAME_MAX_LENGTH}
                            spellcheck={false}
                            aria-label={ui.playerName}
                            onInput={(event: Event) => names[index] = (event.target as HTMLInputElement).value}
                            onKeydown={(event: KeyboardEvent) => event.key === 'Enter' && start()}
                        />
                        {isClaudeSeat(seat) && (
                            <button
                                type="button"
                                class="snookr-ui-welcome__level"
                                title={ui.claude.levels[seat.level]}
                                aria-haspopup="menu"
                                aria-expanded={levelMenu.value === index}
                                onClick={() => levelMenu.value = levelMenu.value === index ? null : index}
                            >
                                {ui.claude.levelShort[seat.level]} ▾
                            </button>
                        )}
                    </div>
                    {index === 1 && [toggle, arrow]}
                    {isClaudeSeat(seat) && levelMenu.value === index && renderLevels(index, seat.level)}
                </div>
            );
        };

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
                        {selectedGame && (
                            <SnookrUiTabs
                                class="snookr-ui-welcome__reds"
                                tabs={BREAK_ORDERS.map(value => ({ value, label: ui.breaks[value] }))}
                                value={breaks.value}
                                onSelect={value => breaks.value = value as BreakOrder}
                            />
                        )}
                        <SnookrUiGoldButton class="snookr-ui-welcome__play" disabled={!canStart()} onClick={start}>
                            {ui.play}
                        </SnookrUiGoldButton>
                        {connecting.value && (
                            <SnookrUiClaudeConnectDialog
                                players={away()}
                                onCancel={() => connecting.value = false}
                                onPlayNow={() => {
                                    connecting.value = false;
                                    launch();
                                }}
                            />
                        )}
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
