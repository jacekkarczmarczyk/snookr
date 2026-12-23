import { describe, expect, it } from 'vitest';
import { CrowdReaction } from './crowdReaction';

describe('the crowd during a shot (SNKR-105)', () => {
    it('applauds once, at the first scoring moment, not waiting for the balls to stop', () => {
        const crowd = new CrowdReaction();

        // the first ball hit, legal: nothing yet
        expect(crowd.react('neutral')).toBeNull();
        expect(crowd.react('scoring')).toBe('applause');
        // the next ball potted
        expect(crowd.react('scoring')).toBeNull();
    });

    it('groans once the shot is a foul, also after the applause (the cue ball in-off later)', () => {
        const crowd = new CrowdReaction();

        expect(crowd.react('scoring')).toBe('applause');
        expect(crowd.react('foul')).toBe('groan');
        expect(crowd.react('foul')).toBeNull();
    });

    it('no applause after the groan; a new shot starts over', () => {
        const crowd = new CrowdReaction();

        expect(crowd.react('foul')).toBe('groan');
        expect(crowd.react('scoring')).toBeNull();
        crowd.reset();
        expect(crowd.react('scoring')).toBe('applause');
    });

    it('a near miss and a good safety only when the crowd is quiet so far (SNKR-120)', () => {
        const crowd = new CrowdReaction();
        expect(crowd.moment('nearMiss')).toBe('groan');
        expect(crowd.moment('goodSafety')).toBeNull();
        crowd.reset();
        expect(crowd.moment('goodSafety')).toBe('applause');
        crowd.reset();
        crowd.react('scoring');
        expect(crowd.moment('nearMiss')).toBeNull();
    });

    it('a way out of a snooker, not when it hit a wrong ball; an in-off later still groans', () => {
        const crowd = new CrowdReaction();
        expect(crowd.moment('snookerEscape')).toBe('applause');
        expect(crowd.react('foul')).toBe('groan');
        crowd.reset();
        // the ball drops too: applauded for the pot, not once more for the safety
        crowd.moment('snookerEscape');
        expect(crowd.moment('goodSafety')).toBeNull();
        expect(crowd.react('scoring')).toBe('applause');
        expect(crowd.react('scoring')).toBeNull();
        crowd.reset();
        crowd.react('foul');
        expect(crowd.moment('snookerEscape')).toBeNull();
    });
});
