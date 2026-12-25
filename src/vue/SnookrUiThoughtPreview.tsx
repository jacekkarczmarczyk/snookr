import { defineComponent, onBeforeUnmount, onMounted, ref } from 'vue';
import type { PropType } from 'vue';
import type { Thinking } from '../classes/displaySettings';
import type { Moment, XY } from '../drawing';
import { paintThought, thoughtTime } from '../drawing/thoughtPainter';
import type { ThoughtMarks } from '../drawing/thoughtPainter';

/** px */
const WIDTH = 132;
const HEIGHT = 52;
const RADIUS = 5;

/** ms between two runs of the balls */
const PAUSE = 500;

const POCKET: XY = { x: 128, y: 3 };
const RED = '#c8202c';

/** One cut into the corner; t: the way of the cue ball in px, at the speed it has till the contact */
const CUE: Moment[] = [{ x: 14, y: 15, t: 0 }, { x: 72, y: 30, t: 60 }];
const AFTER: Moment[] = [{ x: 72, y: 30, t: 60 }, { x: 75, y: 35.5, t: 75 }, { x: 81, y: 40.5, t: 93 }, { x: 90, y: 45, t: 124 }];
const BALL: Moment[] = [{ x: 81, y: 25.7, t: 60 }, { ...POCKET, t: 124 }];
const [CUE_BALL, GHOST] = CUE;

const SHOT: Omit<ThoughtMarks, 'look'> = {
    radius: RADIUS,
    cue: CUE,
    after: AFTER,
    balls: [{ way: BALL, until: 124, aside: false, color: RED }],
    pace: [{ t: 0, way: 0 }, { t: 60, way: 60 }, { t: 124, way: 112 }],
    rolls: 1500,
    length: WIDTH,
    over: [CUE_BALL, GHOST, BALL[0]],
};

/** The same small shot as each way of showing the thinking of Claude draws it on the table (SNKR-164) */
export const SnookrUiThoughtPreview = defineComponent({
    name: 'SnookrUiThoughtPreview',
    props: {
        thinking: { type: String as PropType<Thinking>, required: true },
    },
    setup(props) {
        const canvas = ref<HTMLCanvasElement | null>(null);
        let frame = 0;

        onMounted(() => {
            const context = canvas.value?.getContext('2d');
            if (!context) {
                return;
            }
            const { thinking } = props;
            const scale = window.devicePixelRatio;
            context.canvas.width = Math.round(WIDTH * scale);
            context.canvas.height = Math.round(HEIGHT * scale);
            context.scale(scale, scale);
            // 0: the look does not move, one picture is enough
            const time = thinking === 'off' ? 0 : thoughtTime(thinking, SHOT.rolls);
            const paint = (now: number): void => {
                paintTable(context);
                if (thinking !== 'off') {
                    paintThought(context, { ...SHOT, look: thinking }, time ? now % (time + PAUSE) : Infinity, { point: at => at, size: size => size });
                }
                if (time) {
                    frame = requestAnimationFrame(paint);
                }
            };
            paint(performance.now());
        });
        onBeforeUnmount(() => cancelAnimationFrame(frame));

        return () => <canvas ref={canvas} class="snookr-ui-thought-preview" style={{ width: `${WIDTH}px`, height: `${HEIGHT}px` }} aria-hidden="true" />;
    },
});

function paintTable(context: CanvasRenderingContext2D): void {
    const disc = ({ x, y }: XY, radius: number, fill: string, stroke?: string): void => {
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.fillStyle = fill;
        context.fill();
        if (stroke) {
            context.strokeStyle = stroke;
            context.lineWidth = 1;
            context.stroke();
        }
    };
    // the cloth is the background of the canvas
    context.clearRect(0, 0, WIDTH, HEIGHT);
    disc(POCKET, 10, '#0a0a0a');
    disc(CUE_BALL, RADIUS, '#f6f3e6');
    disc(BALL[0], RADIUS, RED);
    disc(GHOST, RADIUS - 0.5, 'rgb(255 255 255 / .25)', 'rgb(255 255 255 / .6)');
}
