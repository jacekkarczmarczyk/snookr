import { defineComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { POOL_TABLES, drawPoolPreview } from '../classes/SnookrPoolPreview';
import type { SnookrGame } from '../classes/SnookrGame';
import { SnookrGameConfigResolver } from '../classes/SnookrGameConfigResolver';
import { SnookrGameLoader } from '../classes/SnookrGameLoader';
import { getPoolVariant, isPoolGame } from '../classes/snookrPoolGames';
import { isPoolTableSize } from '../classes/snookrPoolTable';
import { SnookrRenderer } from '../classes/SnookrRenderer';
import { Vector } from '../classes/Vector';
import { hasRedsOption, hasTableOption } from './snookrGames';

/**
 * The table of the game in real proportions: snooker games are drawn by the game renderer from their configuration
 * (table artwork, balls in the starting positions), pool games by SnookrPoolPreview.
 */
export const SnookrUiWelcomePreview = defineComponent({
    name: 'SnookrUiWelcomePreview',
    props: {
        game: { type: String, required: true },
        /** Number of reds in the triangle (ignored by the games with the reds fixed) */
        reds: { type: Number, required: true },
        /** Table, e.g. 12 or 9p (ignored by the games with the table fixed) */
        table: { type: String, required: true },
        /** Variant of the rules (pool: the rack and the look of the balls) */
        rules: { type: String, default: '' },
    },
    setup(props) {
        const view = ref<HTMLElement>();
        const canvas = ref<HTMLCanvasElement>();
        const background = ref<HTMLImageElement>();
        const cue = ref<HTMLImageElement>();
        const poolCanvas = ref<HTMLCanvasElement>();

        const renderer = new SnookrRenderer();
        const gameLoader = new SnookrGameLoader(new SnookrGameConfigResolver());
        const games = new Map<string, Promise<SnookrGame>>();
        let shownGame: SnookrGame | null = null;
        let request = 0;

        /** Pool games not implemented yet: the flat preview */
        const isPool = (): boolean => props.game in POOL_TABLES && !isPoolGame(props.game);

        const loadGame = (): Promise<SnookrGame> => {
            const variant = getPoolVariant(props.game, props.rules);
            if (variant) {
                return gameLoader.loadPool({ table: isPoolTableSize(props.table) ? props.table : variant.defaultTable, variant });
            }
            return gameLoader.load(props.game, hasRedsOption(props.game) ? props.reds : undefined, hasTableOption(props.game) ? props.table : undefined);
        };

        const paint = (): void => {
            if (!view.value) {
                return;
            }
            if (isPool()) {
                if (poolCanvas.value) {
                    drawPoolPreview(poolCanvas.value, view.value.clientWidth, view.value.clientHeight, props.game);
                }
                return;
            }
            if (shownGame && renderer.isMounted()) {
                renderer.invalidateCanvasSize();
                renderer.paintCanvas(shownGame.getBallSet(), shownGame.getCueBall(), null, false, false, Vector.create(), false);
            }
        };

        const show = async (): Promise<void> => {
            const currentRequest = ++request;
            if (isPool()) {
                await nextTick();
                paint();
                return;
            }

            const key = `${props.game}:${props.reds}:${props.table}:${props.rules}`;
            let gamePromise = games.get(key);
            if (!gamePromise) {
                gamePromise = loadGame();
                games.set(key, gamePromise);
            }
            const game = await gamePromise;
            if (currentRequest !== request || !view.value || !canvas.value || !background.value || !cue.value) {
                return;
            }

            shownGame = game;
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
        watch(() => [props.game, props.reds, props.table, props.rules], () => void show());

        return () => {
            // style objects only toggle display: the renderer sets the sizes of the elements itself
            const snookerStyle = { display: isPool() ? 'none' : '' };
            const poolStyle = { display: isPool() ? '' : 'none' };
            return (
                <div class="snookr-ui-welcome__table">
                    <div ref={view} class="snookr-ui-welcome__table-view">
                        <img ref={background} style={snookerStyle} alt="" />
                        <canvas ref={canvas} style={snookerStyle} />
                        <img ref={cue} style="display: none" alt="" />
                        <canvas ref={poolCanvas} style={poolStyle} />
                    </div>
                </div>
            );
        };
    },
});
