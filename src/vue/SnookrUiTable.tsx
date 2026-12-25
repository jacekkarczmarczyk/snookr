import { defineComponent, onMounted, ref } from 'vue';
import { bus } from '../bus';
import { publicUrl } from '../publicUrl';

export const SnookrUiTable = defineComponent({
    name: 'SnookrUiTable',
    props: {
        gameId: { type: Number, required: true },
    },
    setup(props) {
        const root = ref<HTMLElement>();
        const canvas = ref<HTMLCanvasElement>();
        const background = ref<HTMLImageElement>();
        const cue = ref<HTMLImageElement>();

        onMounted(() => {
            bus.emit('snookrEvent.tableViewMounted', {
                gameId: props.gameId,
                containerElement: root.value!,
                canvasElement: canvas.value!,
                backgroundImageElement: background.value!,
                cueElement: cue.value!,
            });
        });

        return () => (
            <div ref={root} class="snookr-ui-table">
                <div class="snookr-ui-table__stage">
                    <img ref={background} class="snookr-table-background" />
                    <canvas ref={canvas} class="snookr-table-canvas"></canvas>
                    <img ref={cue} style="display: none" class="snookr-table-cue" src={publicUrl('resources/cue.png')} />
                </div>
            </div>
        );
    },
});
