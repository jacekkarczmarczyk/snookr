import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { SpinPower } from '../match/SpinPower';

/** The full spin, in px from the middle of the ball 64 px wide */
const FULL_SPIN = 24;
const BALL_SIZE = 64;

export const SpinnerBall = defineComponent({
    name: 'SpinnerBall',
    props: {
        spinPower: { type: Object as PropType<SpinPower>, required: true },
        /** How blurred the dot of the spin is (px): a less exact hand is not sure where the tip meets the ball (SNKR-36) */
        blur: { type: Number, default: 0 },
        /** The shot is on its way: the blurred dot runs together to the spin really played (SNKR-136) */
        played: { type: Boolean, default: false },
    },
    setup(props) {
        let drag = false;

        /** From the middle of the ball, whatever is under the pointer: the ball or the dot itself */
        const point = (event: PointerEvent): void => {
            const { left, top, width, height } = (event.currentTarget as HTMLElement).getBoundingClientRect();
            const full = width * FULL_SPIN / BALL_SIZE;
            props.spinPower.setPower((top + height / 2 - event.clientY) / full, (event.clientX - left - width / 2) / full);
        };

        const start = (event: PointerEvent): void => {
            if (event.button === 0) {
                drag = true;
                // dragged on outside of the ball too: the spin stays at its edge
                (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
                point(event);
            }
        };

        const end = (): void => {
            drag = false;
        };

        return () => (
            <div class="snookr-ui-spinner-ball">
                <div
                    class="snookr-ui-spinner-ball__ball"
                    onPointerdown={start}
                    onPointermove={(event: PointerEvent) => drag && point(event)}
                    onPointerup={end}
                    onPointercancel={end}
                >
                    <div
                        class={['snookr-ui-spinner-ball__indicator', { 'is-played': props.played }]}
                        style={{
                            top: (-props.spinPower.getForwardSpinPower() * FULL_SPIN) + 'px',
                            left: (props.spinPower.getSideSpinPower() * FULL_SPIN) + 'px',
                            ...(props.blur > 0 ? { filter: `blur(${props.played ? 0 : props.blur}px)` } : {}),
                        }}
                    ></div>
                </div>
            </div>
        );
    },
});
