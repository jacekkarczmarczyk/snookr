// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { Seat } from '../classes/seats';
import { LEVEL_TRAITS } from '../claude/traits';
import { texts } from '../texts/i18n';
import { SnookrUiPlayerPanel } from './SnookrUiPlayerPanel';

describe('the panel of a player on the board', () => {
    // SNKR-121: the level of a human as the one of Claude
    it('tells the level of whoever plays', () => {
        const { accuracy, claude } = texts().ui;
        const levelOf = (seat: Seat) => mount(SnookrUiPlayerPanel, { props: { player: { name: 'Ann', score: 0 }, seat } })
            .find('.snookr-ui-player-panel__level').text();

        expect(levelOf({ kind: 'claude', level: 'pro' })).toBe(claude.levelShort.pro);
        expect(levelOf({ kind: 'claude', level: 'pro', traits: LEVEL_TRAITS.amateur })).toBe(claude.traits.own);
        expect(levelOf({ kind: 'human', accuracy: 'amateur' })).toBe(accuracy.short.amateur);
        expect(levelOf({ kind: 'human' })).toBe(accuracy.short.exact);
    });
});
