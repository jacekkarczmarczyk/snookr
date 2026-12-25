import { describe, expect, it } from 'vitest';
import { castInstructions, castOf, COMMENTATORS, styleTexts } from './commentators';
import type { CommentatorChoices } from './commentators';
import { COMMENTATORS_STORAGE_KEY, loadCommentators } from './commentatorSettings';

const choices = (some: Partial<CommentatorChoices> = {}): CommentatorChoices => ({ two: false, first: { id: null, voice: null }, second: { id: null, voice: null }, draws: true, ...some });
const ids = (some: Partial<CommentatorChoices>, locale: 'pl' | 'en' = 'pl') => castOf(choices(some), locale).who.map(({ commentator }) => commentator.id);
const chosen = (id: string, voice: string | null = null) => ({ id, voice });

describe('the commentators to choose (SNKR-172)', () => {
    it('each has its style in the skill, headed by its name, and there is no style without a commentator', () => {
        const styles = styleTexts();
        expect(Object.keys(styles).sort()).toEqual(COMMENTATORS.map(({ id }) => id).sort());
        COMMENTATORS.forEach(({ id, name, language }) => {
            expect(styles[id].split('\n')[0].trim()).toBe(`# ${name}`);
            expect(styles[id]).toContain(language === 'pl' ? '**Język:** polski' : '**Language:** English');
        });
    });

    it('nobody chosen: the first one of the language of the page; the chosen one speaks its own', () => {
        expect(ids({})).toEqual(['gmyrek']);
        expect(ids({}, 'en')).toEqual(['partridge']);
        expect(ids({ first: chosen('wagstaff') })).toEqual(['wagstaff']);
        // one there is no more
        expect(ids({ first: chosen('nobody') })).toEqual(['gmyrek']);
    });

    it('two speak one language and are never the same one twice (SNKR-173)', () => {
        expect(ids({ two: true })).toEqual(['gmyrek', 'kredowska']);
        expect(ids({ two: true, first: chosen('kredowska') })).toEqual(['kredowska', 'gmyrek']);
        expect(ids({ two: true, first: chosen('bajarski'), second: chosen('krogulec') })).toEqual(['bajarski', 'krogulec']);
        expect(ids({ two: true, first: chosen('wagstaff'), second: chosen('krogulec') })).toEqual(['wagstaff', 'baulk']);
        expect(ids({ two: true, first: chosen('krogulec'), second: chosen('krogulec') })).toEqual(['krogulec', 'kredowska']);
        // the voice was chosen for the one who cannot sit there
        expect(castOf(choices({ two: true, first: chosen('wagstaff'), second: chosen('krogulec', 'Adam') }), 'pl').who[1].voice).toBeNull();
    });

    it('the session is told the language, the styles, how two talk and whether it draws', () => {
        const told = (some: Partial<CommentatorChoices>) => castInstructions(castOf(choices(some), 'pl'));
        expect(told({})).toBe(styleTexts().gmyrek);
        expect(told({ first: chosen('loftus') })).toMatch(/^\*\*Speak English\*\*/);
        expect(told({ draws: false })).toMatch(/^\*\*Nie rysujesz\*\*/);
        const two = told({ two: true });
        expect(two).toContain('# 1: Jacenty Gmyrek');
        expect(two).toContain('# 2 (nie rysuje, zero znaczników): Halina Kredowska');
        expect(two).toContain('Rysuje tylko 1.');
    });
});

describe('the choice of the commentators remembered', () => {
    const load = (items: Record<string, string>) => loadCommentators({ getItem: key => items[key] ?? null });

    it('is one with the drawing at first, with the voice chosen before there was a choice', () => {
        expect(load({})).toEqual(choices());
        expect(load({ 'snookr.commentatorVoice': 'Adam' })).toEqual(choices({ first: { id: null, voice: 'Adam' } }));
    });

    it('comes back, and what is not valid is left out', () => {
        const saved = choices({ two: true, first: chosen('bajarski', 'Adam'), draws: false });
        expect(load({ [COMMENTATORS_STORAGE_KEY]: JSON.stringify(saved), 'snookr.commentatorVoice': 'Old' })).toEqual(saved);
        expect(load({ [COMMENTATORS_STORAGE_KEY]: '{"two":1,"first":7,"second":{"id":3}}' })).toEqual(choices());
        expect(load({ [COMMENTATORS_STORAGE_KEY]: 'no json' })).toEqual(choices());
    });
});
