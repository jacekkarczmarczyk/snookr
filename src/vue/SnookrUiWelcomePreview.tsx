import { defineComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { SnookrGame } from '../classes/SnookrGame';
import { SnookrGameConfigResolver } from '../classes/SnookrGameConfigResolver';
import { SnookrGameLoader } from '../classes/SnookrGameLoader';
import { getPoolVariant } from '../classes/snookrPoolGames';
import { DEFAULT_POOL_TABLE } from '../classes/snookrPoolTable';
import { SnookrRenderer } from '../classes/SnookrRenderer';
import { Vector } from '../classes/Vector';
import { paintPreviewMarks, previewCueBall } from './previewMarks';
import { DEFAULT_TABLE, hasRedsOption, hasTableOption } from './snookrGames';

/**
 * The table of the game in real proportions, drawn by the game renderer (table artwork, balls in the starting
 * positions), with the marks of what makes the game different (previewMarks). Always the full-size table, whatever size
 * was chosen for the game: so the table does not change from game to game on the list.
 */
export const SnookrUiWelcomePreview = defineComponent({
    name: 'SnookrUiWelcomePreview',
    props: {
        game: { type: String, required: true },
        /** Number of reds in the triangle (ignored by the games with the reds fixed) */
        reds: { type: Number, required: true },
        /** Variant of the rules (pool: the rack and the look of the balls) */
        rules: { type: String, default: '' },
    },
    setup(props) {
        const view = ref<HTMLElement>();
        const canvas = ref<HTMLCanvasElement>();
        const background = ref<HTMLImageElement>();
        const cue = ref<HTMLImageElement>();

        const renderer = new SnookrRenderer();
        const gameLoader = new SnookrGameLoader(new SnookrGameConfigResolver());
        const games = new Map<string, Promise<SnookrGame>>();
        let shown: { game: SnookrGame; id: string; variant: string } | null = null;
        let request = 0;

        const loadGame = (): Promise<SnookrGame> => {
            const variant = getPoolVariant(props.game, props.rules);
            if (variant) {
                return gameLoader.loadPool({ table: DEFAULT_POOL_TABLE, variant });
            }
            return gameLoader.load(props.game, hasRedsOption(props.game) ? props.reds : undefined, hasTableOption(props.game) ? DEFAULT_TABLE : undefined);
        };

        const paint = (): void => {
            if (view.value && shown && renderer.isMounted()) {
                renderer.invalidateCanvasSize();
                renderer.paintCanvas(shown.game.getBallSet(), shown.game.getCueBall(), null, false, false, Vector.create(), false);
                paintPreviewMarks(renderer, shown.game, shown.id, shown.variant);
            }
        };

        const show = async (): Promise<void> => {
            const currentRequest = ++request;
            const { game: id, reds, rules } = props;
            const key = `${id}:${reds}:${rules}`;
            let gamePromise = games.get(key);
            if (!gamePromise) {
                gamePromise = loadGame();
                games.set(key, gamePromise);
            }
            const game = await gamePromise;
            if (currentRequest !== request || !view.value || !canvas.value || !background.value || !cue.value) {
                return;
            }

            const layout = game.getTable().getPoolLayout();
            const cueBallAt = layout && previewCueBall(id, layout);
            if (cueBallAt) {
                game.getCueBall().setPosition(cueBallAt);
            }
            shown = { game, id, variant: getPoolVariant(id, rules)?.id ?? '' };
            renderer.setTable(game.getTable());
            renderer.setResourceLoader(game.getResourceLoader());
            renderer.setBallLook(game.getBallLook());
            if (!renderer.isMounted()) {
                renderer.mount(view.value, canvas.value, background.value, cue.value);
            }
            paint();
        };

        const onResize = (): void => paint();

        onMounted(() => {
            window.addEventListener('resize', onResize);
            void show();
        });
        onBeforeUnmount(() => window.removeEventListener('resize', onResize));
        watch(() => [props.game, props.reds, props.rules], () => void show());

        return () => (
            <div class="snookr-ui-welcome__table">
                <div ref={view} class="snookr-ui-welcome__table-view">
                    <img ref={background} alt="" />
                    <canvas ref={canvas} />
                    <img ref={cue} style="display: none" alt="" />
                </div>
            </div>
        );
    },
});
