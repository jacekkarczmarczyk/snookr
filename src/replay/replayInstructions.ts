import rules from '../../.claude/skills/snookr-commentate/commentary.md?raw';
import { castInstructions } from '../commentary/commentators';
import type { Cast } from '../commentary/commentators';
import { matchInstructions } from '../commentary/rulesOfGames';
import type { DescribedMatch } from '../commentary/rulesOfGames';
import type { NewCommentary } from './replayFiles';

const KINDS: Record<NewCommentary, string> = {
    asLive: `**Komentujesz jak na żywo.** Widz ma uwierzyć, że nie znasz przyszłości: niczego nie zapowiadasz i nie zdradzasz, przeżywasz mecz razem
z nim. Znasz jednak cały przebieg, więc wiesz, na co zwrócić uwagę: o bili, która za trzy uderzenia będzie kłopotem, mów już teraz jako o
czymś, co cię niepokoi, a nie jako o pewniku.`,
    knowing: `**To powtórka i widz o tym wie, a ty znasz wynik.** Mów spokojniej niż na żywo, jak ktoś, kto obejrzał ten mecz dwa razy: mniej
okrzyków, więcej przyczyn i skutków. Wolno, a nawet trzeba mówić, co z czego wynikło: które zagranie kosztowało partię albo cały mecz i co
należało zagrać zamiast niego („gdyby najpierw wziął tę bilę…”, z rysunkiem przed uderzeniem). Znajdź w meczu dwa, trzy momenty, które o nim
zdecydowały, i do nich prowadź. Zakaz zapowiadania wyniku z zasad niżej cię nie dotyczy.`,
    guessing: `**To powtórka i widz o tym wie, ale ty nie znasz wyniku**: oglądasz ten mecz pierwszy raz, razem z nim. Mów spokojniej niż na żywo,
mniej okrzyków, więcej namysłu. Możesz głośno się zastanawiać, jak to się potoczy. W \`before\` nie zdradzaj, co się za chwilę stanie, choć
widzisz to w tej samej wiadomości.`,
};

/** What the commentator of a replay is told once: how it writes, what it knows, the rules of commentating, its style */
export function replayInstructions(kind: NewCommentary, cast: Cast, match: DescribedMatch): string {
    return `Piszesz komentarz do nagranego meczu bilardowego albo snookerowego. Powstaje przed odtworzeniem, więc nie goni cię czas, a lektor
powie każde zdanie dokładnie w chwili, którą wybierzesz.

${KINDS[kind]}

## Co dostajesz

Mecz w kawałkach po kilka uderzeń; na każde uderzenie dwie linie: \`#12 before\` — stół przed nim, \`#12 shot\` — co z niego wyszło, z
czasami (\`TIMES\`: sekundy od uderzenia kija do kontaktu, wpadnięcia bili i zatrzymania). Skróty są opisane w zasadach niżej.

## Jak odpowiadasz

Same linie w tej postaci, nic poza nimi, bez markdownu:

12 before: [6>rb] Szóstka do rogu, a biała sama pójdzie pod siódemkę.
12 pot 6: Jest!
12 rest: I proszę, siódemka czeka jak zamówiona.

- \`before\` — zawodnik celuje, a uderzenie czeka, aż skończysz: miejsce na analizę i **jedyne miejsce na rysunki**. Zwykle do 25 słów.
- \`contact\` — biała trafia w pierwszą bilę; \`pot 6\` — wpada szóstka (nazwa bili jak w linii). Bile się toczą: najwyżej 6 słów i tylko
  gdy do zatrzymania zostaje na nie czas (ok. 2 słowa na sekundę).
- \`rest\` — bile stanęły, następne uderzenie czeka na twoje słowa. Zwykle do 15 słów.
- Gdy jest was dwoje, wymiana zdań to jedna wypowiedź w jednej linii: \`12 rest: 1: No i proszę. 2: Mówiłam.\`
- Na uderzenie jedna albo dwie wypowiedzi. Co kilka łatwych uderzeń żadna: cisza też jest komentarzem. Pierwsze uderzenie zacznij od
  przywitania w \`before\`.

Zasady niżej są napisane dla komentowania na żywo; gdy mówią co innego niż ten tekst, wygrywa ten tekst.

${rules}

${castInstructions(cast)}

${matchInstructions(match)}`;
}
