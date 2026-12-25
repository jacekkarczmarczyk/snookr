import { defineComponent, inject, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { isClaudeSeat } from '../classes/seats';
import type { GameState } from '../classes/SnookrController';
import { loadTuning, PHYSICS_PRESETS, placeTestShot, saveTuning, TEST_SHOTS, testShotPower, TUNING_KNOBS } from '../classes/physicsPresets';
import type { TestShot } from '../classes/physicsPresets';
import { DEFAULT_TUNING, isSameTuning, tunePhysics } from '../classes/snookrRealPhysics';
import { CLAUDE_API } from '../claude/claudeView';
import { getLocale, texts } from '../texts/i18n';
import { physicsPanel } from './physicsPanel';
import { SnookrUiBar } from './SnookrUiBar';
import './snookrPhysicsPanel.css';

/**
 * The physics of the table chosen by the player (SNKR-4, SNKR-190), beside the table: the ready sets, a slider for every
 * value, and the test shots played on the table. The values are kept for the next time; they change between shots. It
 * gives the game the values of the player also while it is closed; a replay plays with those of its record. While it is
 * open the match stands and the players try the table.
 */
export const SnookrUiPhysicsPanel = defineComponent({
    name: 'SnookrUiPhysicsPanel',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
        onStartTrial: { type: Function as PropType<() => void>, required: true },
        onEndTrial: { type: Function as PropType<() => void>, required: true },
    },
    setup(props) {
        const api = inject(CLAUDE_API, null);
        const lastShot = ref<TestShot | null>(null);
        const tuning = reactive(loadTuning(localStorage));

        const rolling = (): boolean => props.gameState.currentGameState.playing;
        const replayed = (): boolean => props.gameState.replay !== null;
        watch([tuning, rolling, replayed], () => {
            saveTuning(localStorage, tuning);
            // the speeds of the rolling balls are in the units of the old values
            if (!rolling() && !replayed()) {
                tunePhysics(tuning);
            }
        }, { immediate: true });
        onBeforeUnmount(() => {
            tunePhysics();
            physicsPanel.open = false;
        });

        // opened while the balls roll or a question waits: the trial begins once a shot may be played
        watch(() => physicsPanel.open && !props.gameState.trial && !replayed() && !props.gameState.choice && props.gameState.currentGameState.shooting, (ready) => {
            if (ready) {
                props.onStartTrial();
            }
        }, { immediate: true });
        watch(() => physicsPanel.open, open => open || props.onEndTrial());

        const play = (shot: TestShot): void => {
            lastShot.value = shot;
            const state = api!.getState();
            const cueBall = state.balls.find(ball => ball.type === 'white')!;
            const object = state.balls.find(ball => ball.type === 'red') ?? state.balls.find(ball => ball.type !== 'white')!;
            const placed = placeTestShot(shot, state.table!.pockets, cueBall.radius);
            const balls = [{ id: cueBall.id, ...placed.cueBall }, ...(placed.object ? [{ id: object.id, ...placed.object }] : [])];
            void api!.tryShot({ balls, aimAt: placed.aimAt, power: () => testShotPower(shot.speed, state.maxShotPower), spin: shot.spin });
        };

        const close = (): void => {
            physicsPanel.open = false;
        };
        /** The arrows move the sliders here, not the spin of the shot */
        const onKeydown = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') {
                close();
            }
            if (event.key.startsWith('Arrow') || event.key === 'Escape') {
                event.stopPropagation();
            }
        };

        return () => {
            if (!physicsPanel.open) {
                return null;
            }
            const { physics } = texts().ui;
            const preset = PHYSICS_PRESETS.find(each => isSameTuning(each.tuning, tuning));
            const withClaude = props.gameState.seats.some(isClaudeSeat);
            const number = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 4 });
            return (
                <aside class="snookr-ui-physics-panel" aria-label={physics.title} onKeydown={onKeydown}>
                    <SnookrUiBar class="snookr-ui-physics-panel__bar">
                        <header class="snookr-ui-gold">
                            {physics.title}
                            <button type="button" title={physics.close} aria-label={physics.close} onClick={close}>
                                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19" /></svg>
                            </button>
                        </header>
                        <div class="snookr-ui-physics-panel__body">
                            {replayed() && <p class="snookr-ui-physics-panel__note">{physics.replay}</p>}
                            {props.gameState.trial && <p>{physics.trial}</p>}
                            <div class="snookr-ui-physics-panel__presets">
                                {PHYSICS_PRESETS.map(({ id, tuning: values }) => (
                                    <button key={id} type="button" class={{ 'is-active': preset?.id === id }} aria-pressed={preset?.id === id} onClick={() => Object.assign(tuning, values)}>{physics.presets[id].name}</button>
                                ))}
                            </div>
                            <p>{preset ? physics.presets[preset.id].about : physics.own}</p>
                            {withClaude && !isSameTuning(tuning, DEFAULT_TUNING) && <p class="snookr-ui-physics-panel__note">{physics.claude}</p>}
                            <details>
                                <summary>{physics.values}</summary>
                                {TUNING_KNOBS.map(({ key, min, max, step }) => (
                                    <label key={key}>
                                        <span>{physics.knobs[key].label}</span>
                                        <output>{number.format(tuning[key])}</output>
                                        <input
                                            type="range"
                                            min={min}
                                            max={max}
                                            step={step}
                                            value={tuning[key]}
                                            onInput={(event: Event) => tuning[key] = Number((event.target as HTMLInputElement).value)}
                                        />
                                        <small>{physics.knobs[key].hint}</small>
                                    </label>
                                ))}
                            </details>
                            {api && (
                                <details>
                                    <summary>{physics.shots}</summary>
                                    <div class="snookr-ui-physics-panel__shots">
                                        {TEST_SHOTS.map(shot => (
                                            <button
                                                key={shot.id}
                                                type="button"
                                                title={physics.tests[shot.id].look}
                                                disabled={props.gameState.trial !== 'free' || rolling()}
                                                class={{ 'is-active': lastShot.value === shot }}
                                                onClick={() => play(shot)}
                                            >
                                                {physics.tests[shot.id].name}
                                            </button>
                                        ))}
                                    </div>
                                    {lastShot.value && <p>{physics.tests[lastShot.value.id].look}</p>}
                                </details>
                            )}
                        </div>
                    </SnookrUiBar>
                </aside>
            );
        };
    },
});
