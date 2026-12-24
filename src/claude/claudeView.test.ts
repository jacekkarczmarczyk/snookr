// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { claudeView, loadLook, LOOK_STORAGE_KEY, setLook } from './claudeView';

describe('the look of the plan on the table', () => {
    it('is remembered', () => {
        setLook('game');
        expect(claudeView.look).toBe('game');
        expect(localStorage.getItem(LOOK_STORAGE_KEY)).toBe('game');
        expect(loadLook()).toBe('game');
        setLook('tv');
        localStorage.removeItem(LOOK_STORAGE_KEY);
    });

    it('starts with TV when nothing valid is remembered, also the old "none"', () => {
        expect(loadLook({ getItem: () => null })).toBe('tv');
        expect(loadLook({ getItem: () => 'none' })).toBe('tv');
        expect(loadLook({ getItem: () => 'game' })).toBe('game');
    });
});
