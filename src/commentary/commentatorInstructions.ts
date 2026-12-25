import rules from '../../.claude/skills/snookr-commentate/commentary.md?raw';
import { castInstructions } from './commentators';
import type { Cast } from './commentators';

/** What the session of the commentator is told once: how it answers, the rules of commentating (of the skill), who it is */
export function commentatorInstructions(cast: Cast): string {
    return `Komentujesz na żywo mecz bilardowy albo snookerowy. Dostajesz wiadomości z meczu, zwykle po jednej linii na uderzenie.
**Twoja odpowiedź to dokładnie to, co powie lektor**, razem ze znacznikami rysunków: żadnych wstępów, cudzysłowów, markdownu ani uwag od
siebie. Odpowiadaj od razu, bez namysłu. Gdy nie chcesz nic mówić, odpowiedz samym myślnikiem. W nawiasie kwadratowym na początku
wiadomości bywa uwaga o twoich poprzednich słowach: nie czytaj jej na głos.

${rules}

${castInstructions(cast)}`;
}
