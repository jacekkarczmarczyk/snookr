import { defineComponent } from 'vue';
import type { PropType } from 'vue';
import type { SpinPower } from '../classes/SpinPower';

interface PointerData {
    layerX: number;
    layerY: number;
    target: HTMLElement;
}

export const SnookrUiSpinnerBall = defineComponent({
    name: 'SnookrUiSpinnerBall',
    props: {
        spinPower: { type: Object as PropType<SpinPower>, required: true },
        /** How blurred the dot of the spin is (px): a less exact hand is not sure where the tip meets the ball (SNKR-36) */
        blur: { type: Number, default: 0 },
        /** The shot is on its way: the blurred dot runs together to the spin really played (SNKR-136) */
        played: { type: Boolean, default: false },
    },
    setup(props) {
        let drag = false;

        const mouseDownOnBall = ({ layerX, layerY, target }: PointerData) => {
            props.spinPower.setPower(-(layerY - target.offsetHeight / 2) / 24, (layerX - target.offsetWidth / 2) / 24);
            drag = true;
            return false;
        };

        const mouseDownOnIndicator = ({ layerX, layerY, target }: PointerData) => {
            return mouseDownOnBall({
                layerX: layerX + target.offsetLeft,
                layerY: layerY + target.offsetTop,
                target: target.parentNode as HTMLElement
            });
        };

        const toPointerData = (event: MouseEvent): PointerData => ({
            layerX: event.layerX,
            layerY: event.layerY,
            target: event.target as HTMLElement,
        });

        const mouseEnter = () => {
            drag = false;
        };

        const mouseMove = (event: MouseEvent) => {
            if (drag) {
                const target = event.target as HTMLElement;
                if (target.classList.contains('snookr-ui-spinner-ball__ball')) {
                    return mouseDownOnBall(toPointerData(event));
                } else if (target.classList.contains('snookr-ui-spinner-ball__indicator')) {
                    return mouseDownOnIndicator(toPointerData(event));
                }
            }
        };

        const endDrag = () => {
            drag = false;
            return false;
        };

        const onBallMouseDown = (event: MouseEvent) => {
            if (event.target === event.currentTarget) {
                mouseDownOnBall(toPointerData(event));
            }
        };

        return () => (
            <div class="snookr-ui-spinner-ball">
                <div
                    class="snookr-ui-spinner-ball__ball"
                    onMouseenter={mouseEnter}
                    onMousemove={mouseMove}
                    onMousedown={onBallMouseDown}
                    onMouseup={endDrag}
                >
                    <div
                        class={['snookr-ui-spinner-ball__indicator', { 'is-played': props.played }]}
                        onMousedown={(event: MouseEvent) => mouseDownOnIndicator(toPointerData(event))}
                        onMouseup={endDrag}
                        style={{
                            top: (-props.spinPower.getForwardSpinPower() * 24) + 'px',
                            left: (props.spinPower.getSideSpinPower() * 24) + 'px',
                            ...(props.blur > 0 ? { filter: `blur(${props.played ? 0 : props.blur}px)` } : {}),
                        }}
                    ></div>
                </div>
            </div>
        );
    },
});
