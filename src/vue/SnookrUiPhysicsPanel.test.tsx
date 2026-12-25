// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nextTick, reactive } from 'vue';
import { PHYSICS_PRESETS } from '../classes/physicsPresets';
import { HUMAN } from '../classes/seats';
import type { Seat } from '../classes/seats';
import type { GameState } from '../classes/SnookrController';
import { DEFAULT_TUNING, getPhysicsTuning, tunePhysics } from '../classes/snookrRealPhysics';
import { texts } from '../texts/i18n';
import { physicsPanel } from './physicsPanel';
import { SnookrUiPhysicsPanel } from './SnookrUiPhysicsPanel';

const CLUB = PHYSICS_PRESETS.find(({ id }) => id === 'club')!.tuning;

function panel(seats: [Seat, Seat] = [HUMAN, HUMAN]) {
    const gameState = reactive({ seats, choice: null, replay: null, trial: null, currentGameState: { playing: false, shooting: true } }) as unknown as GameState;
    const wrapper = mount(SnookrUiPhysicsPanel, { props: { gameState, onStartTrial: () => gameState.trial = 'free', onEndTrial: () => gameState.trial = null } });
    const choose = (name: string) => wrapper.findAll('button').find(button => button.text() === name)!.trigger('click');
    return { gameState, wrapper, choose };
}

describe('the panel of the physics', () => {
    beforeEach(() => {
        localStorage.clear();
        physicsPanel.open = true;
    });
    afterEach(() => tunePhysics());

    it('gives the game the values of the player, also closed, kept for the next match; the menu has the balanced ones', async () => {
        const { ui: { physics } } = texts();
        const first = panel();
        await first.choose(physics.presets.club.name);
        expect(getPhysicsTuning()).toEqual(CLUB);
        first.wrapper.unmount();
        expect(getPhysicsTuning()).toEqual(DEFAULT_TUNING);
        expect(physicsPanel.open).toBe(false);

        const next = panel();
        expect(next.wrapper.find('aside').exists()).toBe(false);
        expect(getPhysicsTuning()).toEqual(CLUB);
        next.wrapper.unmount();
    });

    it('changes nothing while the balls roll, then at once', async () => {
        const { gameState, wrapper, choose } = panel();
        gameState.currentGameState.playing = true;
        await choose(texts().ui.physics.presets.club.name);
        expect(getPhysicsTuning()).toEqual(DEFAULT_TUNING);

        gameState.currentGameState.playing = false;
        await nextTick();
        expect(getPhysicsTuning()).toEqual(CLUB);
        wrapper.unmount();
    });

    it('leaves the physics of the record to a replay; the values of the player come back after it', async () => {
        const { gameState, wrapper, choose } = panel();
        await choose(texts().ui.physics.presets.club.name);
        gameState.replay = {} as GameState['replay'];
        await nextTick();
        const recorded = { ...DEFAULT_TUNING, rollingResistance: 0.005 };
        tunePhysics(recorded);
        for (const playing of [true, false]) {
            gameState.currentGameState.playing = playing;
            await nextTick();
        }
        expect(getPhysicsTuning()).toEqual(recorded);

        gameState.replay = null;
        await nextTick();
        expect(getPhysicsTuning()).toEqual(CLUB);
        wrapper.unmount();
    });

    it('the match stands while it is open; opened with the balls rolling: once they stop', async () => {
        physicsPanel.open = false;
        const { gameState, wrapper } = panel();
        Object.assign(gameState.currentGameState, { playing: true, shooting: false });
        physicsPanel.open = true;
        await nextTick();
        expect(gameState.trial).toBeNull();
        Object.assign(gameState.currentGameState, { playing: false, shooting: true });
        await nextTick();
        expect(gameState.trial).toBe('free');

        physicsPanel.open = false;
        await nextTick();
        expect(gameState.trial).toBeNull();
        wrapper.unmount();
    });

    it('tells that Claude counts for the balanced table, only on another one', async () => {
        const { ui: { physics } } = texts();
        const { wrapper, choose } = panel([HUMAN, { kind: 'claude', level: 'pro' }]);
        expect(wrapper.text()).not.toContain(physics.claude);
        await choose(physics.presets.tv.name);
        expect(wrapper.text()).toContain(physics.claude);
        wrapper.unmount();
    });
});
