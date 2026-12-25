import { describe, expect, it } from 'vitest';
import { crowdLevel, loadSoundSettings, murmurLevel } from './soundSettings';

const load = (saved: unknown) => loadSoundSettings({ getItem: () => saved === null ? null : JSON.stringify(saved) });

// SNKR-131: the murmur of the hall has its own volume
describe('the settings of the sound', () => {
    it('everything is on by default', () => {
        expect(load(null)).toEqual({ murmur: true, murmurVolume: 1, crowd: true, crowdVolume: 1, commentator: true, commentatorVolume: 1 });
    });

    it('settings from before the murmur had its own volume: the murmur as the crowd', () => {
        expect(load({ crowd: false, crowdVolume: 0.3 })).toMatchObject({ murmur: false, murmurVolume: 0.3, crowd: false, crowdVolume: 0.3 });
    });

    it('the murmur off, the reactions of the crowd still heard', () => {
        const settings = load({ murmur: false, murmurVolume: 0.5, crowd: true, crowdVolume: 0.8 });
        expect(murmurLevel(true, settings)).toBe(0);
        expect(crowdLevel(settings)).toBe(0.8);
        expect(murmurLevel(true, { ...settings, murmur: true })).toBe(0.5);
    });

    it('no murmur on the welcome screen, the settings as they were (SNKR-148)', () => {
        const settings = load({ murmur: true, murmurVolume: 0.5 });
        expect(murmurLevel(false, settings)).toBe(0);
        expect(settings).toMatchObject({ murmur: true, murmurVolume: 0.5 });
        expect(murmurLevel(true, settings)).toBe(0.5);
    });
});
