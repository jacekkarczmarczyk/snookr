import { reactive, watch } from 'vue';
import { castOf, commentatorOf } from './commentators';
import type { Cast, Commentator, CommentatorChoice, CommentatorChoices } from './commentators';
import type { VoiceWish } from './commentatorVoice';
import { getLocale } from '../texts/i18n';

export const COMMENTATORS_STORAGE_KEY = 'snookr.commentators';
/** The voice alone, from before there were commentators to choose */
const VOICE_STORAGE_KEY = 'snookr.commentatorVoice';

/**
 * Who commentates as remembered, the defaults for what is missing or not valid.
 *
 * @param storage the storage to read (localStorage when omitted)
 */
export function loadCommentators(storage?: Pick<Storage, 'getItem'>): CommentatorChoices {
    type Saved = Partial<Record<keyof CommentatorChoices, unknown>> | null;
    let saved = null as Saved;
    let voice: string | null = null;
    try {
        const from = storage ?? localStorage;
        voice = from.getItem(VOICE_STORAGE_KEY);
        saved = JSON.parse(from.getItem(COMMENTATORS_STORAGE_KEY) ?? 'null') as Saved;
    } catch {
        // no storage, or not what was saved: the defaults
    }
    const choice = (value: unknown): CommentatorChoice => {
        const { id, voice: chosen } = (value ?? {}) as Partial<Record<keyof CommentatorChoice, unknown>>;
        return { id: typeof id === 'string' ? id : null, voice: typeof chosen === 'string' ? chosen : null };
    };
    return {
        two: saved?.two === true,
        first: saved ? choice(saved.first) : { id: null, voice },
        second: choice(saved?.second),
        draws: saved?.draws !== false,
    };
}

export const commentatorChoices: CommentatorChoices = reactive(loadCommentators());

watch(commentatorChoices, value => {
    try {
        localStorage.setItem(COMMENTATORS_STORAGE_KEY, JSON.stringify(value));
    } catch {
        // storage not available - kept only for this page load
    }
});

/** Who commentates now (reactive) */
export function castNow(): Cast {
    return castOf(commentatorChoices, getLocale());
}

/**
 * The voices of those whose words are read, also of a record: the ones chosen when they commentate now, else those that
 * suit them.
 *
 * @param by their ids; empty: not known, the usual ones of the language of the page
 */
export function voicesFor(by: readonly string[]): VoiceWish[] {
    const now = castNow().who;
    const known = by.map(commentatorOf).filter((each): each is Commentator => each !== undefined);
    const who = known.length ? known : castOf({ two: true, first: { id: null, voice: null }, second: { id: null, voice: null }, draws: true }, getLocale()).who.map(({ commentator }) => commentator);
    return who.map(commentator => ({ language: commentator.language, voice: commentator.voice, chosen: now.find(each => each.commentator === commentator)?.voice ?? null }));
}
