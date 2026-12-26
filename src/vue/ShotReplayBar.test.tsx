// @vitest-environment happy-dom
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { displaySettings } from '../match/displaySettings';
import { texts } from '../texts/i18n';
import { ShotReplayBar } from './ShotReplayBar';

enableAutoUnmount(afterEach);
afterEach(() => {
    displaySettings.replaySlowdown = 1;
});

it('a click on how many times slower plays the replay from the start, also on the same one; the × and Esc end it (SNKR-239)', async () => {
    const onReplay = vi.fn();
    const onStop = vi.fn();
    const wrapper = mount(ShotReplayBar, { props: { onReplay, onStop, onPause: () => undefined, playing: true } });
    const speeds = () => wrapper.findAll('.snookr-ui-replay__speeds button');
    const chosen = () => speeds().filter(each => each.attributes('aria-pressed') === 'true').map(each => each.text());
    expect(speeds().map(each => each.text())).toEqual(['1×', '2×', '4×', '8×', '12×', '16×']);
    expect(chosen()).toEqual(['1×']);
    await speeds()[3].trigger('click');
    expect(displaySettings.replaySlowdown).toBe(8);
    expect(chosen()).toEqual(['8×']);
    await speeds()[3].trigger('click');
    expect(onReplay).toHaveBeenCalledTimes(2);

    expect(wrapper.find('.is-playing').exists()).toBe(true);
    await wrapper.setProps({ playing: false });
    expect(wrapper.find('.is-playing').exists()).toBe(false);
    expect(chosen()).toEqual([]);
    expect(onStop).not.toHaveBeenCalled();
    await wrapper.find('.snookr-ui-close').trigger('click');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(onStop).toHaveBeenCalledTimes(2);
});

it('is paused and goes on only while it is played; the arrows go to another shot of a training (SNKR-239)', async () => {
    const onPause = vi.fn();
    const onStep = vi.fn();
    const { shotReplay, replay } = texts().ui;
    const wrapper = mount(ShotReplayBar, { props: { onReplay: () => undefined, onStop: () => undefined, onPause, onStep, playing: true, shots: { shot: 1, of: 2 } } });
    const button = (words: string) => wrapper.find<HTMLButtonElement>(`[title="${words}"]`);
    await button(replay.pause).trigger('click');
    expect(onPause).toHaveBeenLastCalledWith(true);
    await wrapper.setProps({ paused: true });
    // it does not pulse, but how slow it is played is still seen
    expect(wrapper.find('.is-playing').exists()).toBe(false);
    expect(wrapper.findAll('[aria-pressed="true"]')).toHaveLength(1);
    await button(replay.resume).trigger('click');
    expect(onPause).toHaveBeenLastCalledWith(false);

    expect(button(shotReplay.previous).element.disabled).toBe(true);
    await button(shotReplay.next).trigger('click');
    expect(onStep).toHaveBeenLastCalledWith(1);
    await wrapper.setProps({ paused: false, playing: false, shots: { shot: 2, of: 2 } });
    expect(button(replay.pause).element.disabled).toBe(true);
    expect(button(shotReplay.next).element.disabled).toBe(true);
    await button(shotReplay.previous).trigger('click');
    expect(onStep).toHaveBeenLastCalledWith(-1);

    // one shot of a match has no other
    await wrapper.setProps({ shots: undefined });
    expect(button(shotReplay.next).exists()).toBe(false);
});
