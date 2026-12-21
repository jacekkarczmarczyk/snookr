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
                        class="snookr-ui-spinner-ball__indicator"
                        onMousedown={(event: MouseEvent) => mouseDownOnIndicator(toPointerData(event))}
                        onMouseup={endDrag}
                        style={{ top: (-props.spinPower.getForwardSpinPower() * 24) + 'px', left: (props.spinPower.getSideSpinPower() * 24) + 'px' }}
                    ></div>
                </div>
            </div>
        );
    },
});
