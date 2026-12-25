import { defineComponent, inject, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { BREAK_ORDERS } from '../classes/gameState';
import type { BreakOrder, GameState } from '../classes/gameState';
import { HUMAN_ACCURACIES } from '../classes/humanAccuracy';
import { HUMAN, isClaudeSeat } from '../classes/seats';
import type { Seat } from '../classes/seats';
import { appSettings } from '../claude/app/appSettings';
import { CLAUDE_API } from '../claude/claudeView';
import { CLAUDE_LEVEL_IDS } from '../claude/levels';
import { getLocale, LOCALES, setLocale, texts } from '../texts/i18n';
import type { Locale } from '../texts/i18n';
import { SnookrUiAppSettingsButton } from './SnookrUiAppSettings';
import { SnookrUiBar } from './SnookrUiBar';
import { awayClaudes } from './SnookrUiClaudeConnect';
import type { AwayClaude } from './SnookrUiClaudeConnect';
import { CLOTH_COLORS, LOOK_CLOTH, normalizeCloth, normalizeLook, TABLE_LOOKS } from '../drawing';
import { loadGameOptions, saveGameOptions } from './gameOptions';
import type { GameOptions } from './gameOptions';
import { AVAILABLE, defaultTable, GAMES, hasRedsOption, hasTableOption, normalizeClock, RED_COUNTS } from '../classes/snookrGames';
import { clockOptions, defaultPlayerName, gameList, hasLookOption, rulesChoices, rulesOptions, tableOptions } from './snookrGames';
import type { Discipline } from '../classes/snookrGames';
import { SnookrUiFullScreenButton } from './SnookrUiFullScreenButton';
import { SnookrUiGameList } from './SnookrUiGameList';
import { loadLastGame, MAX_RACE_TO } from './lastGame';
import { SnookrUiRaceSelector } from './SnookrUiRaceSelector';
import { SnookrUiReplays } from './SnookrUiReplays';
import { SnookrUiStartDialog } from './SnookrUiStartDialog';
import type { StartChoice } from './SnookrUiStartDialog';
import { SnookrUiTabs } from './SnookrUiTabs';
import { claudeLevelName, SnookrUiTraitsDialog } from './SnookrUiTraitsDialog';
import { SnookrUiUpdate } from './SnookrUiUpdate';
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

/** The levels of the hand of a human on the list (SNKR-36): exact first, the default */
const HUMAN_LEVELS = ['exact', ...HUMAN_ACCURACIES] as const;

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
        /** Claude can play only where it can be connected with the page (main.ts provides its API then) */
        const claudeAvailable = inject(CLAUDE_API, null) !== null;
        // the last match started: its game and options (SNKR-114)
        const last = loadLastGame();
        const ofLast = <T,>(value: T | null | undefined): Partial<Record<Discipline, T>> => last && value !== null && value !== undefined ? { [last.discipline]: value } : {};
        const discipline = ref<Discipline>(last?.discipline ?? 'snooker');
        const selected = reactive<Record<Discipline, string | null>>({ snooker: GAMES.snooker[0].id, pool: null, ...ofLast(last?.game) });
        const raceTo = reactive<Record<Discipline, number>>({ snooker: props.gameState.raceTo, pool: POOL_DEFAULT_RACE_TO, ...ofLast(last?.raceTo) });
        // the options of each game as last played (the start dialog, SNKR-75); the last match as it was
        const options = reactive<Record<string, GameOptions>>(last ? { [last.game]: { ...loadGameOptions(last.game), reds: last.reds, table: last.table, rules: last.rules, clock: last.clock, breaks: last.breaks } } : {});
        const optionsOf = (gameId: string): GameOptions => options[gameId] ?? loadGameOptions(gameId);
        const setOptions = (gameId: string, change: Partial<GameOptions>): void => {
            options[gameId] = { ...optionsOf(gameId), ...change };
        };
        // the hand of a human everywhere (SNKR-36)
        const lastSeats: [Seat, Seat] = last ? last.seats : [props.gameState.seats[0], props.gameState.seats[1]];
        const seats = reactive<[Seat, Seat]>(claudeAvailable ? lastSeats : [lastSeats[0].kind === 'human' ? lastSeats[0] : HUMAN, lastSeats[1].kind === 'human' ? lastSeats[1] : HUMAN]);
        const names = reactive<[string, string]>(last
            ? [last.names[0] ?? defaultPlayerName(0, seats), last.names[1] ?? defaultPlayerName(1, seats)]
            : [props.gameState.players[0].name, props.gameState.players[1].name]);
        /** The player whose list of the levels of Claude is open */
        const levelMenu = ref<0 | 1 | null>(null);
        /** The player whose traits are being set (SNKR-142) */
        const traitsOf = ref<0 | 1 | null>(null);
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
        const away = (): AwayClaude[] => claudeAvailable ? awayClaudes({ seats, claudeConnection: props.gameState.claudeConnection }, playerNames()) : [];
        /** The dialog after Play is open (SNKR-75) */
        const dialogOpen = ref(false);

        const start = (): void => {
            if (canStart() && selected[discipline.value]) {
                dialogOpen.value = true;
            }
        };

        const launch = (): void => {
            const gameId = selected[discipline.value];
            if (!canStart() || !gameId) {
                return;
            }
            const { reds, table, rules, clock, breaks, look, cloth } = optionsOf(gameId);
            // the look of the table goes with the options of the game (the router sets it for the match)
            saveGameOptions(gameId, { look, cloth });
            starting.value = true;
            props.onStart(discipline.value, gameId, playerNames(), raceTo[discipline.value], reds, table, rules, clock, [seats[0], seats[1]], breaks).finally(() => starting.value = false);
        };

        /** The choices of the game in the dialog: only the ones it has */
        const choicesOf = (gameId: string): StartChoice[] => {
            const { ui } = texts();
            const current = optionsOf(gameId);
            const choices: StartChoice[] = [];
            // the rules: the variant, the reds, the clock, who breaks the next frame
            if (rulesOptions(gameId).length) {
                // the table and the clock the variant is usually played with
                choices.push({ key: 'rules', group: 'rules', label: ui.start.rules, tabs: rulesOptions(gameId), value: current.rules, onSelect: rules => setOptions(gameId, { rules, table: defaultTable(gameId, rules), clock: normalizeClock(gameId, rules, undefined) }) });
            }
            // 9-ball: its rules one by one, the table and the clock stay
            rulesChoices(gameId, current.rules).forEach(choice => choices.push({ ...choice, group: 'rules', value: current.rules, onSelect: rules => setOptions(gameId, { rules }) }));
            if (hasRedsOption(gameId)) {
                choices.push({ key: 'reds', group: 'rules', label: ui.start.reds, tabs: RED_COUNTS.map(count => ({ value: String(count), label: ui.reds(count) })), value: String(current.reds), onSelect: reds => setOptions(gameId, { reds: Number(reds) }) });
            }
            if (clockOptions(gameId, current.rules).length) {
                choices.push({ key: 'clock', group: 'rules', label: ui.start.clock, tabs: clockOptions(gameId, current.rules), value: current.clock ? '1' : '0', onSelect: clock => setOptions(gameId, { clock: clock === '1' }) });
            }
            choices.push({ key: 'breaks', group: 'rules', label: ui.start.breaks, tabs: BREAK_ORDERS.map(value => ({ value, label: ui.breaks[value] })), value: current.breaks, onSelect: breaks => setOptions(gameId, { breaks: breaks as BreakOrder }) });
            if (props.gameState.claudeConnection?.own) {
                // the game starts the commentator by itself (SNKR-182), also of a match of people
                const { commentator, withCommentary, withoutCommentary } = ui.claude;
                choices.push({ key: 'commentary', group: 'rules', label: commentator, tabs: [{ value: '0', label: withoutCommentary }, { value: '1', label: withCommentary }], value: appSettings.commentary ? '1' : '0', onSelect: value => appSettings.commentary = value === '1' });
            }
            // the table: its size, its look and its cloth
            if (hasTableOption(gameId)) {
                choices.push({ key: 'table', group: 'table', label: ui.start.table, tabs: tableOptions(gameId), value: current.table, onSelect: table => setOptions(gameId, { table }) });
            }
            if (hasLookOption(gameId, current.table)) {
                // the look comes with its cloth, the cloth can be changed then (SNKR-30)
                choices.push({ key: 'look', group: 'table', label: ui.start.look, tabs: TABLE_LOOKS.map(value => ({ value, label: ui.tableLooks[value] })), value: current.look, onSelect: look => setOptions(gameId, { look: normalizeLook(look), cloth: LOOK_CLOTH[normalizeLook(look)] }) });
                choices.push({ key: 'cloth', group: 'table', label: ui.start.cloth, tabs: CLOTH_COLORS.map(value => ({ value, label: ui.cloths[value] })), value: current.cloth, onSelect: cloth => setOptions(gameId, { cloth: normalizeCloth(cloth, current.look) }) });
            }
            return choices;
        };

        /** The levels of the seat with what they mean (mock SNKR-42, variant B): of Claude, or of the hand of a human (SNKR-36) */
        const renderLevels = (index: 0 | 1, seat: Seat) => {
            const { claude, accuracy } = texts().ui;
            const items = seat.kind === 'claude'
                ? CLAUDE_LEVEL_IDS.map(level => ({ key: level, active: level === seat.level && !seat.traits, label: claude.levels[level], hint: claude.levelHints[level], seat: { kind: 'claude', level } as Seat }))
                : HUMAN_LEVELS.map(level => ({ key: level, active: level === (seat.accuracy ?? 'exact'), label: accuracy.levels[level], hint: accuracy.hints[level], seat: level === 'exact' ? HUMAN : { kind: 'human', accuracy: level } as Seat }));
            return (
                <div class={['snookr-ui-welcome__levels', { 'snookr-ui-welcome__levels--right': index === 1 }]} role="menu">
                    {items.map(item => (
                        <button
                            key={item.key}
                            type="button"
                            role="menuitemradio"
                            aria-checked={item.active}
                            class={{ 'is-active': item.active }}
                            onClick={() => {
                                setSeat(index, item.seat);
                                levelMenu.value = null;
                            }}
                        >
                            {item.label}
                            <small>{item.hint}</small>
                        </button>
                    ))}
                    {seat.kind === 'claude' && (
                        <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={!!seat.traits}
                            class={['snookr-ui-welcome__customize', { 'is-active': !!seat.traits }]}
                            onClick={() => {
                                traitsOf.value = index;
                                levelMenu.value = null;
                            }}
                        >
                            {claude.traits.customize}
                            <small>{claude.traits.customizeHint}</small>
                        </button>
                    )}
                </div>
            );
        };

        const renderTraits = (index: 0 | 1) => {
            const seat = seats[index];
            return isClaudeSeat(seat) && (
                <SnookrUiTraitsDialog
                    seat={seat}
                    onCancel={() => traitsOf.value = null}
                    onDone={changed => {
                        setSeat(index, changed);
                        traitsOf.value = null;
                    }}
                />
            );
        };

        const renderPlayer = (index: 0 | 1) => {
            const seat = seats[index];
            const { ui } = texts();
            const arrow = <span class="snookr-ui-welcome__arrow">{index === 0 ? '▶' : ''}</span>;
            // a human or Claude: next to the arrow (mock SNKR-42, variant B)
            const toggle = claudeAvailable && (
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
                        <button
                            type="button"
                            class="snookr-ui-welcome__level"
                            title={seat.kind === 'claude' ? claudeLevelName(seat, 'levels') : ui.accuracy.levels[seat.accuracy ?? 'exact']}
                            aria-haspopup="menu"
                            aria-expanded={levelMenu.value === index}
                            onClick={() => levelMenu.value = levelMenu.value === index ? null : index}
                        >
                            {seat.kind === 'claude' ? claudeLevelName(seat, 'levelShort') : ui.accuracy.short[seat.accuracy ?? 'exact']} ▾
                        </button>
                    </div>
                    {index === 1 && [toggle, arrow]}
                    {levelMenu.value === index && renderLevels(index, seat)}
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
                        <div class="snookr-ui-welcome__corner">
                            <SnookrUiTabs
                                class="snookr-ui-welcome__language"
                                aria-label={ui.language}
                                tabs={LOCALES.map(locale => ({ value: locale, label: locale }))}
                                value={getLocale()}
                                onSelect={value => setLocale(value as Locale)}
                            />
                            <div class="snookr-ui-welcome__buttons">
                                <SnookrUiReplays />
                                {props.gameState.claudeConnection?.own && <SnookrUiAppSettingsButton />}
                                <SnookrUiFullScreenButton />
                            </div>
                        </div>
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
                            onStart={gameId => {
                                select(gameId);
                                start();
                            }}
                        />
                        {dialogOpen.value && selectedGame && (
                            <SnookrUiStartDialog
                                title={games.find(game => game.id === selectedGame)?.name ?? ''}
                                choices={choicesOf(selectedGame)}
                                away={away()}
                                onCancel={() => dialogOpen.value = false}
                                onPlay={() => {
                                    dialogOpen.value = false;
                                    launch();
                                }}
                            />
                        )}
                    </aside>
                    {traitsOf.value !== null && renderTraits(traitsOf.value)}
                    <SnookrUiUpdate />
                    <main class="snookr-ui-welcome__preview">
                        <SnookrUiWelcomePreview game={preview.id} reds={optionsOf(preview.id).reds} rules={optionsOf(preview.id).rules} />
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
