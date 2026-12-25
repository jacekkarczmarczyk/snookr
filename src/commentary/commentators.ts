import together from '../../.claude/skills/snookr-commentate/two.md?raw';
import type { Locale } from '../texts/i18n';

/**
 * A commentator to choose (SNKR-172): a made-up person whose style is a file of the skill (styles/<id>.md). It speaks its
 * own language whatever the page speaks.
 */
export interface Commentator {
    id: string;
    name: string;
    language: Locale;
    /** The voice that suits it when none is chosen */
    voice: 'male' | 'female';
    /** In a few words, for the choice */
    about: Record<Locale, string>;
}

export const COMMENTATORS: readonly Commentator[] = [
    { id: 'gmyrek', name: 'Jacenty Gmyrek', language: 'pl', voice: 'male', about: { pl: 'trener przy tablicy, rysuje i teoretyzuje', en: 'a coach at the board, draws and theorises' } },
    { id: 'bajarski', name: 'Przemko Bajarski', language: 'pl', voice: 'male', about: { pl: 'erudyta, zderzacz hadronów i katedry', en: 'a man of learning, colliders and cathedrals' } },
    { id: 'szafraniec', name: 'Włodzisław Szafraniec', language: 'pl', voice: 'male', about: { pl: 'głos wielkich chwil, napięcie i patos', en: 'the voice of great moments, tension and pathos' } },
    { id: 'szumilas', name: 'Damian Szumilas', language: 'pl', voice: 'male', about: { pl: 'piłkarski, emocje i przejęzyczenia', en: 'from football, all emotion and slips of the tongue' } },
    { id: 'jemiola', name: 'Rafael Jemioła', language: 'pl', voice: 'male', about: { pl: 'znawca z klubu, technika i pozycja', en: 'the expert of the club, technique and position' } },
    { id: 'krogulec', name: 'Przybysław Krogulec', language: 'pl', voice: 'male', about: { pl: 'chłodny analityk, suchy humor', en: 'a cool analyst, dry humour' } },
    { id: 'kredowska', name: 'Halina Kredowska', language: 'pl', voice: 'female', about: { pl: 'prowadziła klub, zna się na ludziach', en: 'ran a club, knows people' } },
    { id: 'partridge', name: 'Jonty Partridge', language: 'en', voice: 'male', about: { pl: 'dawny mistrz, ciepły i dowcipny', en: 'a former champion, warm and witty' } },
    { id: 'mulligan', name: 'Shane Mulligan', language: 'en', voice: 'male', about: { pl: 'myśli na głos jak zawodowiec', en: 'thinks out loud like a professional' } },
    { id: 'wagstaff', name: 'Syd Wagstaff', language: 'en', voice: 'male', about: { pl: 'szalony erudyta na całe gardło', en: 'a mad scholar at full volume' } },
    { id: 'huckaby', name: 'Roy Huckaby', language: 'en', voice: 'male', about: { pl: 'zakochany poeta, same zachwyty', en: 'a poet in love, all rapture' } },
    { id: 'loftus', name: 'Toby Loftus', language: 'en', voice: 'male', about: { pl: 'szept i cisza dawnych transmisji', en: 'the whisper and the silence of old broadcasts' } },
    { id: 'baulk', name: 'Peggy Baulk', language: 'en', voice: 'female', about: { pl: 'była sędzia, poważna mina i cięty język', en: 'a former referee, deadpan' } },
];

/** One of the commentators of the match, and the voice chosen for it */
export interface CommentatorChoice {
    /** null: the usual one of the language of the page */
    id: string | null;
    /** The name of the voice; null: the one that suits it */
    voice: string | null;
}

/** Who commentates (SNKR-173): one or two; whether the first one draws on the table (the second one never does) */
export interface CommentatorChoices {
    two: boolean;
    first: CommentatorChoice;
    second: CommentatorChoice;
    draws: boolean;
}

/** The commentators of the match, the one who draws first */
export interface Cast {
    who: { commentator: Commentator; voice: string | null }[];
    draws: boolean;
}

/** Those of the match when nobody is chosen: a man and a woman, two voices nobody mixes up */
const USUAL: Record<Locale, readonly [string, string]> = { pl: ['gmyrek', 'kredowska'], en: ['partridge', 'baulk'] };

export function commentatorOf(id: string | null): Commentator | undefined {
    return COMMENTATORS.find(each => each.id === id);
}

/** Those who may sit next to the first one: of its language */
export function partnersOf(first: Commentator): Commentator[] {
    return COMMENTATORS.filter(each => each !== first && each.language === first.language);
}

/** Who commentates by what is chosen */
export function castOf({ two, first, second, draws }: CommentatorChoices, locale: Locale): Cast {
    const lead = commentatorOf(first.id) ?? commentatorOf(USUAL[locale][0])!;
    const who = [{ commentator: lead, voice: first.voice }];
    if (two) {
        const chosen = partnersOf(lead).find(({ id }) => id === second.id);
        const [one, other] = USUAL[lead.language];
        who.push({ commentator: chosen ?? commentatorOf(lead.id === other ? one : other)!, voice: chosen ? second.voice : null });
    }
    return { who, draws };
}

const STYLES: Record<string, string> = Object.fromEntries(
    Object.entries(import.meta.glob<string>('../../.claude/skills/snookr-commentate/styles/*.md', { query: '?raw', import: 'default', eager: true }))
        .map(([path, text]) => [path.replace(/^.*\/|\.md$/g, ''), text]),
);

/** The styles in the files of the skill, by the ids */
export function styleTexts(): Readonly<Record<string, string>> {
    return STYLES;
}

/** What the session is told about who it is: the language, whether it draws, how two of them talk, the styles */
export function castInstructions({ who, draws }: Cast): string {
    const styles = who.map(({ commentator }) => STYLES[commentator.id]);
    return [
        ...(who[0].commentator.language === 'en' ? ['**Speak English**, though the rules above are in Polish: the audience knows no Polish. Say the balls, the pockets and the terms as an English commentator does.'] : []),
        ...(draws ? [] : ['**Nie rysujesz**: żadnych znaczników w nawiasach kwadratowych, choć mówią o nich zasady i styl. Pokazuj słowami.']),
        ...(who.length > 1 ? [together, ...styles.map((style, index) => style.replace(/^# /, index ? `# ${index + 1} (nie rysuje, zero znaczników): ` : '# 1: '))] : styles),
    ].join('\n\n');
}
