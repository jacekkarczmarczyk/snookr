import { defineComponent, onMounted, ref, watch } from 'vue';
import type { PropType } from 'vue';
import { BallPainter, FRONT_ORIENTATION } from '../drawing';
import type { BallLook } from '../drawing';

const painter = new BallPainter();

/** A ball beside the table, as it looks on it, its number towards the viewer */
export const BallPicture = defineComponent({
    name: 'BallPicture',
    props: {
        look: { type: Object as PropType<BallLook>, required: true },
        /** The diameter (px) */
        size: { type: Number, required: true },
    },
    setup(props) {
        const canvas = ref<HTMLCanvasElement | null>(null);
        const paint = (): void => {
            const context = canvas.value?.getContext('2d');
            if (!canvas.value || !context) {
                return;
            }
            const pixels = Math.round(props.size * window.devicePixelRatio);
            canvas.value.width = pixels;
            canvas.value.height = pixels;
            painter.paint(context, pixels / 2, pixels / 2, pixels / 2, FRONT_ORIENTATION, props.look);
        };
        onMounted(paint);
        watch(() => [props.look, props.size], paint, { flush: 'post' });

        return () => <canvas ref={canvas} style={{ width: `${props.size}px`, height: `${props.size}px` }} />;
    },
});
