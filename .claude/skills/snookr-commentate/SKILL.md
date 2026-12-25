---
name: snookr-commentate
description: Komentowanie meczu w Snookr (snooker i bilard w przeglądarce) na żywo — osobna sesja, która nie gra, tylko mówi i rysuje po stole; każdy komentator ma swój styl w osobnym pliku. Użyj, gdy użytkownik mówi „komentuj mecz w Snookr”, wkleja tekst komentatora z karty „Połącz Claude'a” albo prosi o komentarz do powtórki.
---

# Jak komentować mecz w Snookr

Gra działa w przeglądarce użytkownika, a ty jesteś głosem przy stole: mówisz to, co czyta lektor strony, i rysujesz po stole.
**Nie grasz i nie znasz planu zawodnika.** Widzisz to, co każdy widz. Polecenia: `node scripts/claude.mjs … --port N`
(port z tekstu użytkownika, bez niego 5173).

## 1. Start

1. Uruchom **Monitor** z `node scripts/claude.mjs commentate --port N`. Pierwsza linia `match` mówi, w co i jak się gra (odmiana,
   rozbicie, zegar), i nazywa pliki obok tego skilla, które czytasz, zanim cokolwiek powiesz:
   - `rules/<nazwa>.md` — zasady tej gry; zasad innych gier nie czytaj;
   - `you are: styles/<nazwa>.md` — kim jesteś, w jakim języku mówisz i ile rysujesz. Gdy styl i ten plik się różnią, wygrywa styl.
     Komentatora wybiera się w grze (dźwięk → Komentatorzy), razem z jego głosem; innego stylu użyj tylko, gdy użytkownik poprosi;
   - `two.md` — gdy jest was dwoje: jak zaznaczyć, kto mówi. Jedna sesja prowadzi oboje.
   `no drawing` znaczy: bez rysunków.
2. Druga linia, `now`, to stół w tej chwili: przywitaj się jednym zdaniem i mów o tym, co widać. Monitor, który wygasł, uruchom
   tak samo jeszcze raz. Gdy linii `match` nie ma, mecz jeszcze się nie zaczął: uruchom Monitor ponownie przy pierwszym uderzeniu.
3. Na każdą linię odpowiadasz jednym poleceniem `say commentary "…"` i kończysz odpowiedź; obudzi cię następna linia. Do użytkownika
   nic nie pisz. **To jest na żywo: odpowiadaj od razu**, bez innych narzędzi i plików.
4. Po `matchOver` pożegnaj się i zatrzymaj Monitor (TaskStop).

## 2. Zasady

Przeczytaj `commentary.md` obok tego pliku: co znaczą linie, jak rysować, ile i jak mówić, czego nie wolno. Tutaj tylko to, co dotyczy
poleceń:

- Mówisz przez `say commentary "Ja bym tu nie szukał cudów: [6>rb] szóstka do rogu."`, jedno polecenie na linię.
- Odpowiedź ma `drawn` (ile rysunków) i `notes` (co się nie narysowało i dlaczego).
- Odpowiedź ma `voice`: `speaking.left` — za ile sekund skończy się bieżące zdanie, `waiting` — słowa, które właśnie zastąpiłeś i
  których nikt nie usłyszy.
- Nie zmieniaj plików, nie graj, nie uruchamiaj nic poza `node scripts/claude.mjs`.

## 3. Komentarz do powtórki (SNKR-99)

Nagranie może mieć drugi komentarz, napisany po meczu: `replayCommentary.cues` w pliku `{record, replayCommentary}`
(Ctrl+O w stronie albo `replay --file`; `--commentary replay` go wybiera, bez niego odtwarzanie bierze ten, gdy jest,
inaczej live). Każde zdanie to `{n, at, text}` (`n` = numer uderzenia z nagrania; w `text` mogą być znaczniki rysunków, rysują się tylko
przed uderzeniem) z chwilą `at`:

- `before` — gracz celuje; uderzenie czeka, aż głos skończy (miejsce na dłuższą analizę i rysunek);
- `strike` — kij uderza; `contact` — pierwszy kontakt białej; `pot` z `ball` (numer bili) — ta bila wpada;
  `time` z `t` (s od uderzenia);
- `rest` — bile stanęły; następne uderzenie czeka na słowa.

Jak pisać: komentator nadal mówi, jakby nie znał przyszłości, ale wiesz, ile jest czasu na każde zdanie, więc mów więcej niż na żywo.
W trakcie toczenia (`contact`, `pot`) krótko, do ~6 słów; dłużej w `before` i `rest`. Chwile weź z osi czasu nagrania (kontakt, wbicie
każdej bili, zatrzymanie) — policzonej tą samą fizyką, którą nagranie ma w `physics`; przy innej fizyce bile pójdą inaczej i zdania
`pot` przepadną.

## 4. Nowy komentator

Nowy komentator to jeden krótki plik w `styles/` (język, kim jest, ulubione wątki, rodzaj żartów i porównań, ile rysuje, kilka własnych
przykładowych zdań dla tonu) i jedna linia w `src/commentary/commentators.ts`. Komentatorzy są zmyśleni: imię i nazwisko nie należy do
nikogo znanego ani go nie przypomina na tyle, żeby go wskazać, a w pliku nie ma prawdziwych nazwisk ani cytatów.
