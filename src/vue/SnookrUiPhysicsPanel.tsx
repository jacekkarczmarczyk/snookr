import { defineComponent, inject, onBeforeUnmount, reactive, ref, watch } from 'vue';
import type { PropType } from 'vue';
import type { GameState } from '../classes/SnookrController';
import { loadTuning, PHYSICS_PRESETS, placeTestShot, saveTuning, TEST_SHOTS, testShotPower, TUNING_KNOBS } from '../classes/physicsPresets';
import type { TestShot } from '../classes/physicsPresets';
import { tunePhysics } from '../classes/snookrRealPhysics';
import { CLAUDE_API } from '../claude/claudeView';
import './snookrPhysicsPanel.css';

/**
 * The tool to choose the physics by eye (SNKR-4, the dev build, in Polish only): the presets, a slider for every
 * value, and the test shots played on the table. The values are kept for the next time; they change between shots.
 */
export const SnookrUiPhysicsPanel = defineComponent({
    name: 'SnookrUiPhysicsPanel',
    props: {
        gameState: { type: Object as PropType<GameState>, required: true },
    },
    setup(props) {
        const api = inject(CLAUDE_API, null);
        const open = ref(false);
        const error = ref('');
        const lastShot = ref<TestShot | null>(null);
        const tuning = reactive(loadTuning(localStorage));

        const rolling = (): boolean => props.gameState.currentGameState.playing;
        watch([tuning, rolling], () => {
            saveTuning(localStorage, tuning);
            // the speeds of the rolling balls are in the units of the old values
            if (!rolling()) {
                tunePhysics(tuning);
            }
        }, { immediate: true });
        onBeforeUnmount(() => tunePhysics());

        // the rules may take a test shot for a foul: their question would lie over the panel
        let testing = false;
        let starting = false;
        watch(() => props.gameState.choice, (choice) => {
            if (choice && testing) {
                api!.choose(0);
            }
        }, { flush: 'post' });
        watch(rolling, (now) => {
            if (now && !starting) {
                testing = false;
            }
        }, { flush: 'sync' });

        const isPreset = (id: string): boolean => {
            const preset = PHYSICS_PRESETS.find(each => each.id === id)!;
            return TUNING_KNOBS.every(({ key }) => preset.tuning[key] === tuning[key]);
        };

        const play = async (shot: TestShot): Promise<void> => {
            error.value = '';
            lastShot.value = shot;
            const state = api!.getState();
            const cueBall = state.balls.find(ball => ball.type === 'white')!;
            const object = state.balls.find(ball => ball.type === 'red') ?? state.balls.find(ball => ball.type !== 'white')!;
            const placed = placeTestShot(shot, state.table!.pockets, cueBall.radius);
            const balls = [{ id: cueBall.id, ...placed.cueBall }, ...(placed.object ? [{ id: object.id, ...placed.object }] : [])];
            const ready = api!.setUp({ balls, player: Math.max(0, state.turn.player) });
            testing = true;
            starting = true;
            const result = ready.ok
                ? await api!.shoot({ aimAt: placed.aimAt, power: testShotPower(shot.speed, state.maxShotPower), spin: shot.spin, showFor: 0 })
                : ready;
            starting = false;
            if (!result.ok) {
                error.value = result.error;
            }
        };

        return () => api && (open.value
            ? (
                <aside class="snookr-ui-physics-panel">
                    <header>
                        <b>Fizyka</b>
                        <button type="button" onClick={() => open.value = false}>Zwiń</button>
                    </header>
                    <div class="snookr-ui-physics-panel__presets">
                        {PHYSICS_PRESETS.map(({ id, name, about, tuning: values }) => (
                            <button type="button" title={about} class={{ 'is-active': isPreset(id) }} aria-pressed={isPreset(id)} onClick={() => Object.assign(tuning, values)}>{name}</button>
                        ))}
                    </div>
                    {TUNING_KNOBS.map(({ key, label, hint, min, max, step }) => (
                        <label title={hint}>
                            <span>{label}</span>
                            <output>{String(Number(tuning[key].toFixed(4))).replace('.', ',')}</output>
                            <input
                                type="range"
                                min={min}
                                max={max}
                                step={step}
                                value={tuning[key]}
                                onInput={(event: Event) => tuning[key] = Number((event.target as HTMLInputElement).value)}
                            />
                        </label>
                    ))}
                    <h3>Uderzenia próbne</h3>
                    <p>Zdejmują ze stołu pozostałe bile. Oba miejsca przy stole muszą być dla ludzi.</p>
                    <div class="snookr-ui-physics-panel__shots">
                        {TEST_SHOTS.map(shot => (
                            <button type="button" title={shot.look} disabled={rolling()} class={{ 'is-active': lastShot.value === shot }} onClick={() => void play(shot)}>{shot.name}</button>
                        ))}
                    </div>
                    {lastShot.value && <p>{lastShot.value.look}</p>}
                    {error.value && <p class="snookr-ui-physics-panel__error">{error.value}</p>}
                </aside>
            )
            : <button type="button" class="snookr-ui-physics-panel__opener" onClick={() => open.value = true}>Fizyka</button>);
    },
});
