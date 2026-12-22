import { computed, defineComponent, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { commentatorLevel } from '../classes/soundSettings';
import { POOL_BALL_COLORS } from '../drawing';
import { CLAUDE_API, CLAUDE_LOOKS, claudeView, setLook, setVoice } from '../claude/claudeView';
import { commentatorVoice, silenceCommentary, speakCommentary, voicesOf } from '../claude/commentatorVoice';
import type { ApiMessage } from '../claude/types';
import { getLocale, texts } from '../texts/i18n';
import './snookrClaudePanel.css';

/** The colours of the snooker balls for the dots of the plan */
const BALL_COLORS: Record<string, string> = {
    white: '#f2eee3', red: '#c4122f', yellow: '#f2c00f', green: '#0b7a3e', brown: '#6e3b1c', blue: '#1b4fb8', pink: '#f27fa6', black: '#151515',
};

/** Narrower free space by the table: the panel is a button that opens it over the table */
const MIN_WIDTH = 240;
const MAX_WIDTH = 360;
const GAP = 8;

function time(at: number): string {
    return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/**
 * What Claude says while playing (src/claude): the plan of the player at the table, the last comment and the debug
 * log, in the free space by the table, in the look of claudeView (as the game or as TV). The texts are shown as
 * text, never as HTML. Only in the dev build (main.ts provides the API).
 */
export const SnookrUiClaudePanel = defineComponent({
    name: 'SnookrUiClaudePanel',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const api = inject(CLAUDE_API, null);
        const freeWidth = ref(0);
        const open = ref(false);
        let observer: ResizeObserver | null = null;

        const measure = (): void => {
            const canvas = document.querySelector('.snookr-table-canvas');
            freeWidth.value = canvas ? window.innerWidth - canvas.getBoundingClientRect().right - 2 * GAP : 0;
        };
        onMounted(() => {
            measure();
            const canvas = document.querySelector('.snookr-table-canvas');
            observer = new ResizeObserver(measure);
            if (canvas) {
                observer.observe(canvas);
            }
            window.addEventListener('resize', measure);
        });
        onBeforeUnmount(() => {
            observer?.disconnect();
            window.removeEventListener('resize', measure);
        });

        const panel = api?.panelState();
        const active = computed(() => !!panel && (panel.messages.log.length > 0 || panel.levels.some(level => level !== null)));
        const player = computed(() => props.gameState.currentPlayer);
        const plan = computed(() => panel?.messages.plans[player.value] ?? null);
        const comment = computed(() => {
            const [first, second] = panel?.messages.comments ?? [null, null];
            return first && second ? (first.id > second.id ? first : second) : first ?? second;
        });
        const debug = computed(() => panel?.messages.log.filter(message => message.kind === 'debug') ?? []);
        const commentary = computed(() => panel?.messages.commentary ?? null);

        // the commentator is heard (SNKR-83): only his words, not the plans, unless the sound of the game is muted
        watch(() => commentary.value?.id, id => {
            if (id !== undefined && commentary.value && !props.gameState.muted && commentatorLevel() > 0 && claudeView.look !== 'none') {
                speakCommentary(commentary.value.text, getLocale(), claudeView.voice, commentatorLevel());
            }
        });
        watch(() => props.gameState.muted || commentatorLevel() === 0, silent => silent && silenceCommentary());
        onBeforeUnmount(silenceCommentary);

        /** The voices of the browser (they come a moment after the page loads) */
        const voices = ref<{ name: string; lang: string }[]>([]);
        const loadVoices = (): void => {
            voices.value = typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices().map(({ name, lang }) => ({ name, lang }));
        };
        onMounted(() => {
            loadVoices();
            if (typeof speechSynthesis !== 'undefined') {
                speechSynthesis.addEventListener('voiceschanged', loadVoices);
            }
        });
        onBeforeUnmount(() => {
            if (typeof speechSynthesis !== 'undefined') {
                speechSynthesis.removeEventListener('voiceschanged', loadVoices);
            }
        });

        /** The voice of the commentator, of the language of the page (SNKR-83); shown with the commentator only */
        const voiceChoice = () => {
            const locale = getLocale();
            const list = voicesOf(voices.value, locale);
            if (!commentary.value || !list.length) {
                return null;
            }
            const current = commentatorVoice(list, locale, claudeView.voice)?.name;
            return (
                <label class="snookr-ui-claude-panel__toggle">
                    {texts().ui.claude.voice}
                    <select value={current} onChange={(event: Event) => setVoice((event.target as HTMLSelectElement).value)}>
                        {list.map(voice => <option key={voice.name} value={voice.name}>{voice.name}</option>)}
                    </select>
                </label>
            );
        };

        const name = (index: number | null): string => (index === null ? null : props.gameState.players[index]?.name) ?? 'Claude';
        const level = (index: number): string | null => {
            const id = panel?.levels[index];
            return id ? texts().ui.claude.levels[id] : null;
        };

        const steps = (message: ApiMessage) => {
            const state = api!.getState();
            return (message.plan ?? []).map((step, index) => {
                const ball = state.balls[step.ball];
                const pocket = step.pocket === undefined ? undefined : state.table?.pockets[step.pocket];
                const number = ball?.number ?? 0;
                // the stripes 9-15 in the colours of 1-7
                const color = ball?.type === 'pool' ? POOL_BALL_COLORS[number > 8 ? number - 8 : number] : BALL_COLORS[ball?.type ?? 'white'];
                const balls: Record<string, string> = texts().rules.balls;
                const name = ball?.type === 'pool' ? String(number) : balls[ball?.type ?? 'white'] ?? ball?.type;
                const label = [name, pocket ? `→ ${texts().ui.claude.pocket(pocket.along, pocket.across)}` : null].filter(Boolean).join(' ');
                return { number: index + 1, color, label, potted: !!ball?.potted };
            });
        };

        const stepList = (message: ApiMessage) => (
            <ol class="snookr-ui-claude-panel__steps">
                {steps(message).map(step => (
                    <li key={step.number} class={step.potted ? 'is-done' : ''}>
                        <span class="snookr-ui-claude-panel__number">{step.number}</span>
                        <span class="snookr-ui-claude-panel__ball" style={{ background: step.color }} />
                        <span>{step.label}</span>
                    </li>
                ))}
            </ol>
        );

        const commentBlock = () => comment.value && (
            <div class="snookr-ui-claude-panel__comment">
                <span class="snookr-ui-claude-panel__who">{`${texts().ui.claude.comment} · ${name(comment.value.player)}`}</span>
                <p>{comment.value.text}</p>
            </div>
        );

        const commentaryBlock = () => commentary.value && (
            <div class="snookr-ui-claude-panel__comment snookr-ui-claude-panel__commentary">
                <span class="snookr-ui-claude-panel__who">{texts().ui.claude.commentator}</span>
                <p>{commentary.value.text}</p>
            </div>
        );

        const log = () => (
            <details class="snookr-ui-claude-panel__log">
                <summary>{texts().ui.claude.debugLog(debug.value.length)}</summary>
                <pre>{debug.value.map(message => `${time(message.at)}  ${message.player}  ${message.text}`).join('\n')}</pre>
            </details>
        );

        const showPlans = () => (
            <label class="snookr-ui-claude-panel__toggle">
                <input type="checkbox" checked={claudeView.showPlans} onChange={(event: Event) => claudeView.showPlans = (event.target as HTMLInputElement).checked} />
                {texts().ui.claude.showPlans}
            </label>
        );

        /** What is shown of Claude (SNKR-69): nothing, as the game, as TV; remembered */
        const looks = () => (
            <div class="snookr-ui-claude-panel__looks" role="radiogroup" aria-label={texts().ui.claude.look}>
                {CLAUDE_LOOKS.map(look => (
                    <button
                        type="button"
                        role="radio"
                        aria-checked={claudeView.look === look}
                        class={{ 'is-active': claudeView.look === look }}
                        title={texts().ui.claude.lookHints[look]}
                        onClick={() => {
                            setLook(look);
                            open.value = false;
                        }}
                    >
                        {texts().ui.claude.looks[look]}
                    </button>
                ))}
            </div>
        );

        const footer = () => <div class="snookr-ui-claude-panel__footer">{looks()}{showPlans()}{voiceChoice()}{log()}</div>;

        const content = () => {
            const at = player.value;
            const levelName = level(at);
            if (claudeView.look === 'tv') {
                return [
                    <header class="snookr-ui-claude-panel__plate">
                        <span class="snookr-ui-claude-panel__name">{name(at)}</span>
                        {levelName && <span class="snookr-ui-claude-panel__level">{levelName}</span>}
                        <span class="snookr-ui-claude-panel__break">{texts().ui.claude.breakScore(props.gameState.players[at]?.breakValue ?? 0)}</span>
                    </header>,
                    plan.value && <h3>{texts().ui.claude.plan}</h3>,
                    plan.value && stepList(plan.value),
                    plan.value && <p class="snookr-ui-claude-panel__plan-text">{plan.value.text}</p>,
                    commentBlock(),
                    commentaryBlock(),
                    footer(),
                ];
            }
            return [
                <header class="snookr-ui-claude-panel__plate">
                    <span class={`snookr-ui-claude-panel__seat snookr-ui-claude-panel__seat--${at}`} />
                    <strong>{name(at)}</strong>
                    {levelName && <span class="snookr-ui-claude-panel__level">{levelName}</span>}
                </header>,
                plan.value && <h3>{texts().ui.claude.plan}</h3>,
                plan.value && <p class="snookr-ui-claude-panel__plan-text">{plan.value.text}</p>,
                plan.value && stepList(plan.value),
                commentBlock(),
                commentaryBlock(),
                footer(),
            ];
        };

        return () => {
            if (!active.value) {
                return null;
            }
            // nothing shown: only the button, the panel opens over the table (in the look of the game) to change it
            const hidden = claudeView.look === 'none';
            const look = `snookr-ui-claude-panel--${hidden ? 'game' : claudeView.look}`;
            if (freeWidth.value >= MIN_WIDTH && !hidden) {
                return <aside class={`snookr-ui-claude-panel ${look}`} style={{ width: `${Math.min(MAX_WIDTH, freeWidth.value)}px` }}>{content()}</aside>;
            }
            return [
                <button type="button" class="snookr-ui-claude-panel__opener" onClick={() => open.value = !open.value}>Claude</button>,
                open.value && <aside class={`snookr-ui-claude-panel snookr-ui-claude-panel--over ${look}`}>{content()}</aside>,
            ];
        };
    },
});
