// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { SpinPower } from '../match/SpinPower';
import { SpinnerBall } from './SpinnerBall';

it('the dot follows the pointer from the middle of the ball, over the dot itself and outside of the ball too', async () => {
    const spinPower = reactive(new SpinPower()) as SpinPower;
    const wrapper = mount(SpinnerBall, { props: { spinPower } });
    const ball = wrapper.find('.snookr-ui-spinner-ball__ball');
    const dot = wrapper.find('.snookr-ui-spinner-ball__indicator');
    const element = ball.element as HTMLElement;
    element.getBoundingClientRect = () => new DOMRect(100, 200, 64, 64);
    element.setPointerCapture = vi.fn();
    const spin = () => [spinPower.getForwardSpinPower(), spinPower.getSideSpinPower()];

    await ball.trigger('pointermove', { clientX: 144, clientY: 232 });
    expect(spin()).toEqual([0, 0]);
    // the press and the moves land on the dot, as it lies under the pointer
    await dot.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 132, clientY: 226 });
    expect(spin()).toEqual([0.25, 0]);
    await dot.trigger('pointermove', { clientX: 138, clientY: 244 });
    expect(spin()).toEqual([-0.5, 0.25]);
    await ball.trigger('pointermove', { clientX: 400, clientY: 232 });
    expect(spin()).toEqual([0, 1]);
    await ball.trigger('pointerup');
    await ball.trigger('pointermove', { clientX: 132, clientY: 232 });
    expect(spin()).toEqual([0, 1]);
});
