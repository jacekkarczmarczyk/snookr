import { describe, expect, it } from 'vitest';
import { CLAUDE_LEVEL_IDS, CLAUDE_LEVELS } from './levels';
import { claudePlayer, headLevel, LEVEL_TRAITS, parseTraits, traitsParam } from './traits';

describe('the traits of a player of Claude (SNKR-142)', () => {
    it.each(CLAUDE_LEVEL_IDS)('%s: the traits of the level give exactly the level', id => {
        expect(claudePlayer(id)).toBe(CLAUDE_LEVELS[id]);
        expect(claudePlayer(id, LEVEL_TRAITS[id])).toEqual(CLAUDE_LEVELS[id]);
    });

    it('each trait makes only its own errors, less with a higher value', () => {
        const errors = (trait: 'accuracy' | 'touch' | 'eye', value: number) => {
            const { aimSigma, aimPerPower, blunderRate, powerSigma, spinSigma, bridge, eyeSigma } = claudePlayer('club', { ...LEVEL_TRAITS.club, [trait]: value });
            return { accuracy: [aimSigma, blunderRate], touch: [powerSigma, spinSigma, aimPerPower, bridge], eye: [eyeSigma] };
        };
        for (const trait of ['accuracy', 'touch', 'eye'] as const) {
            for (let value = 1; value <= 100; value++) {
                const [less, more] = [errors(trait, value - 1), errors(trait, value)];
                more[trait].forEach((error, index) => expect(error).toBeLessThan(less[trait][index]));
                for (const other of (['accuracy', 'touch', 'eye'] as const).filter(each => each !== trait)) {
                    expect(more[other]).toEqual(less[other]);
                }
            }
        }
    });

    it('plans and sees as the level with the nearest head, whatever level it was made from', () => {
        expect(headLevel(0)).toBe('amateur');
        expect(headLevel(55)).toBe('club');
        expect(claudePlayer('amateur', { ...LEVEL_TRAITS.amateur, head: 100 }).planDepth).toBe(CLAUDE_LEVELS.efren.planDepth);
    });

    it('reads what it writes, and nothing else', () => {
        expect(traitsParam(LEVEL_TRAITS.amateur)).toBe('45-15-25-20-65');
        expect(parseTraits('45-15-25-20-65')).toEqual(LEVEL_TRAITS.amateur);
        for (const wrong of [undefined, '', '45-15-25-20', '45-15-25-20-101', '45-15-25-20-65-1', 'a-b-c-d-e']) {
            expect(parseTraits(wrong)).toBeNull();
        }
    });
});
